#!/usr/bin/env python3
"""Verify that the five runtime-*-r56.json acceptance files describe the current build.

Per file:
  1. `runId`, `generatedAt`, `artifactSha256`, `installedSha256`, `sourceSha256` are present;
     artifact and installed equal the current `lib/client.js` and the desktop profile copy; every
     top-level `sourceSha256` key covers the composer's `SOURCE_FILES` table and matches the
     current source file.
  2. Every nested `sourceHashes`/`sourceSha256` map is resolved the same way (repo-relative key or
     basename). The single exception is an object declaring
     `role: "pre-sparse-alpha-fix baseline"`: its own `sourceSha256` is the A/B baseline, checked
     against its `sourceSnapshot` stamp and required to differ from the current source. Free-text
     notes are not provenance and are never read as hashes.
  3. Every stamp carrying both `path` and `sha256` (artifact, installed, harness, bundle, capture,
     text mask, ...) exists and hashes to the recorded value; a `harness` object must name
     `/tmp/bq-r52-probe/fullbook-harness.js`.
  4. `generatedAt` is not earlier than the newest mtime among the current sources, the artifact,
     the installed copy, the harness, and every stamp file the file references; a nested
     `generatedAt` is likewise not earlier than the stamps below it and not later than the file's
     own `generatedAt`. Comparison is UTC ISO.
  5. Structured hash fields never carry the known stale prefixes `e57d4f141d51`, `339be0`,
     `b127727c99da`; `5e3eede` is accepted only inside the declared baseline object.
  6. The numbers the evidence is cited for: sample pixel gate clean with failing negative anchors;
     fullbook patch/seam/nonMaskChange/outside zero with a failing blue-line negative; full 983 /
     focused 299; claims 33 green, 33 killed, 0 failures; sparse-alpha `after` is `color` with
     12/255 ink.

Usage:
    python3 acceptance/verify-runtime-provenance.py [--dir DIR]
    python3 acceptance/verify-runtime-provenance.py --selftest

Exit code 0 only when every check passes.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]

FILES = (
    'runtime-sample-r56.json',
    'runtime-fullbook-echo-r56.json',
    'runtime-background-bench-r56.json',
    'runtime-counterexamples-r56.json',
    'runtime-text-mask-r56.json',
)
REQUIRED_TOP = ('runId', 'generatedAt', 'artifactSha256', 'installedSha256', 'sourceSha256')
EXPECTED_RUN_IDS = {
    'runtime-sample-r56.json': 'r61-sample',
    'runtime-fullbook-echo-r56.json': 'r61-fullbook',
    'runtime-background-bench-r56.json': 'r61-bench',
    'runtime-counterexamples-r56.json': 'r61-counterexamples',
    'runtime-text-mask-r56.json': 'r61-text-mask',
}

ARTIFACT = REPO / 'lib/client.js'
INSTALLED = Path('/Users/pengweiye/Documents/codes/deepseek-harness/apps/desktop/.desktop-build'
                 '/development/home/profiles/desktop/node_modules/dsh-better-quotes/lib/client.js')
HARNESS = Path('/tmp/bq-r52-probe/fullbook-harness.js')
FULLBOOK_LOG = Path('/tmp/bq-r61-probe/fullbook-r61.log')
SAMPLE_CAPTURE = Path('/tmp/bq-r61-probe/runtime-sample-r61.json')
SAMPLE_GATE = Path('/tmp/bq-r61-probe/sample-pixel-gate-r61.json')
INTERACTION = Path('/tmp/bq-r61-probe/runtime-interaction-r61.json')
DOCUMENT_SWITCH = Path('/tmp/bq-r61-probe/runtime-document-switch-r61.json')
FULLBOOK_GATE = Path('/tmp/bq-r56-probe/pixel-gate-r56.json')
FULLBOOK_NEGATIVE = Path('/tmp/bq-r60-probe/gate-negative-final/pixel-gate-r61-negative.json')
BENCH_LOG = Path('/tmp/bq-r61-probe/background-bench-r61.log')
SPARSE = Path('/tmp/bq-r61-probe/sparse-alpha-r61.json')
CLASSIFIER_AB = Path('/tmp/bq-r61-probe/classifier-ab-r61.log')
RUNTIME_RESULTS = Path('/tmp/bq-r45-audit/runtime-probe-result.json')
POINTER = Path('/tmp/bq-r45-audit/pointer-probe-result.json')
POINTER_PARTIAL = Path('/tmp/bq-r45-audit/pointer-partial-probe-result.json')
SOURCE_GEOMETRY = Path('/tmp/bq-r45-audit/source-overlap-probe-result.json')
LIFECYCLE = Path('/tmp/bq-r45-audit/lifecycle-probe-result.json')
BASELINE_SOURCE = Path('/tmp/bq-r60-audit/src/client/reading/inplace-background.ts')
BASELINE_BUNDLE = Path('/tmp/bq-r49-fix/background-before-r61.js')
REPEAT_DUMP = Path('/tmp/bq-r49-fix/dump-gap-space-149-q1.json')
BENCH_BUNDLE = Path('/tmp/bq-r52-probe/inplace-background-r52.mjs')
CHECK_STATUS = Path('/tmp/bq-r61-probe/check-status-r61.json')
COMPOSER = HERE / 'compose-runtime-evidence.py'
EXPECTED_GENERATED_AT = '2026-11-29T10:41:21.280Z'

# Mirrors write-evidence-r61.py SOURCE_FILES: the keys the composer writes for source hashes.
SOURCE_FILES = {
    'PdfPages.tsx': 'src/client/pdf/PdfPages.tsx',
    'pdf-runtime.ts': 'src/client/pdf/pdf-runtime.ts',
    'page-blocks.ts': 'src/client/pdf/page-blocks.ts',
    'use-pdf-reader.ts': 'src/client/pdf/use-pdf-reader.ts',
    'InPlaceLayer.tsx': 'src/client/reading/InPlaceLayer.tsx',
    'inplace-background.ts': 'src/client/reading/inplace-background.ts',
    'inplace-fit.ts': 'src/client/reading/inplace-fit.ts',
    'inplace-projection.ts': 'src/client/reading/inplace-projection.ts',
    'translation.ts': 'src/client/reading/translation.ts',
    'ReadingView.tsx': 'src/client/reading/ReadingView.tsx',
    'styles.interaction.ts': 'src/client/styles.interaction.ts',
    'locales.interaction.ts': 'src/client/locales.interaction.ts',
}

BASELINE_ROLE = 'pre-sparse-alpha-fix baseline'
BASELINE_PREFIX = '5e3eede'
STALE_PREFIXES = ('e57d4f141d51', '339be0', 'b127727c99da')

HASH_KEYS = frozenset({
    'sha', 'sha256', 'sourceSha256', 'sourceHashes', 'artifactSha256', 'installedSha256',
    'rasterSha256', 'maskSha256', 'gitHead', 'artifactReproduced',
})
HASH_MAP_KEYS = frozenset({'capture', 'captures', 'fixtures'})
SOURCE_MAP_KEYS = frozenset({'sourceSha256', 'sourceHashes'})

HEX = re.compile(r'^[0-9a-f]{40}$|^[0-9a-f]{64}$')
ALPHA = re.compile(r'^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)$')
TIME = re.compile(r'^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})$')


def sha256(path):
    """SHA-256 of a file's bytes."""
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def dump_hashes(path):
    """SHA-256 of the base64 raster and mask strings stored in a probe dump."""
    document = json.loads(Path(path).read_text())
    return tuple(hashlib.sha256(document[key].encode()).hexdigest()
                 for key in ('raster', 'mask'))


def load_json(path):
    """Read one JSON evidence source."""
    return json.loads(Path(path).read_text())


def stamp_record(path, milliseconds=False):
    """Rebuild a composer stamp with its recorded path, bytes, hash, and mtime precision."""
    path = Path(path)
    info = path.stat()
    precision = 'milliseconds' if milliseconds else 'seconds'
    mtime = datetime.fromtimestamp(info.st_mtime, timezone.utc).isoformat(timespec=precision).replace('+00:00', 'Z')
    return {'path': str(path), 'bytes': info.st_size, 'sha256': sha256(path), 'mtime': mtime}


def mtime_utc(path):
    """File mtime as an aware UTC datetime."""
    return datetime.fromtimestamp(Path(path).stat().st_mtime, timezone.utc)


def parse_time(text):
    """Parse an ISO-8601 UTC timestamp with optional fractional seconds; None when malformed."""
    match = TIME.match(str(text).strip())
    if match is None:
        return None
    date, clock, fraction, zone = match.groups()
    moment = datetime.strptime(f'{date}T{clock}', '%Y-%m-%dT%H:%M:%S')
    if fraction:
        moment = moment.replace(microsecond=int(fraction[:6].ljust(6, '0')))
    if zone == 'Z':
        offset = timedelta(0)
    else:
        sign = 1 if zone[0] == '+' else -1
        offset = sign * timedelta(hours=int(zone[1:3]), minutes=int(zone[4:6]))
    return moment.replace(tzinfo=timezone(offset))


def stale(value):
    """First stale-evidence prefix the hash carries, if any."""
    for prefix in STALE_PREFIXES:
        if value.startswith(prefix):
            return prefix
    return None


def repository_file(path):
    """The path itself when it is a file inside the repository, else None."""
    candidate = Path(path)
    if not candidate.is_file():
        return None
    try:
        candidate.resolve().relative_to(REPO.resolve())
    except ValueError:
        return None
    return candidate


def resolve_source(key):
    """Map a source-hash key (repo-relative or basename) to a current repository file."""
    key = str(key).strip()
    candidate = repository_file(REPO / key)
    if candidate is not None:
        return candidate
    name = Path(key).name
    mapped = SOURCE_FILES.get(key) or SOURCE_FILES.get(name)
    if mapped is not None:
        candidate = repository_file(REPO / mapped)
        if candidate is not None:
            return candidate
    matches = sorted(path for path in (REPO / 'src').rglob(name) if repository_file(path) is not None)
    if len(matches) == 1:
        return matches[0]
    return None


class Report:
    """Collected checks and failures for one validation run."""

    def __init__(self):
        self.checks = 0
        self.failures = []
        self.observations = []

    def check(self, ok, where, message):
        self.checks += 1
        if not ok:
            self.failures.append((where, message))
        return ok

    def observe(self, message):
        self.observations.append(message)


class Scan:
    """Everything the recursive walk found, with the JSON path of each finding."""

    def __init__(self):
        self.hashes = []       # (jsonpath, value, inside_baseline)
        self.stamps = []       # {'jsonpath', 'node', 'inside_baseline'}
        self.source_maps = []  # (jsonpath, mapping, inside_baseline)
        self.baselines = []    # (jsonpath, node)
        self.harnesses = []    # (jsonpath, node)
        self.times = []        # (jsonpath, raw generatedAt)


def join(jpath, key):
    """Join a JSON path with a key."""
    return f'{jpath}/{key}' if jpath else str(key)


def walk(node, jpath, inside_baseline, scan):
    """Collect hashes, stamps, source maps, baselines, harness stanzas, and generatedAt values."""
    if isinstance(node, dict):
        baseline_here = node.get('role') == BASELINE_ROLE
        if baseline_here:
            scan.baselines.append((jpath, node))
        context = inside_baseline or baseline_here
        if isinstance(node.get('path'), str) and isinstance(node.get('sha256'), str):
            scan.stamps.append({'jsonpath': jpath, 'node': node, 'inside_baseline': context})
        if isinstance(node.get('generatedAt'), str):
            scan.times.append((jpath, node['generatedAt']))
        for key, value in node.items():
            child = join(jpath, key)
            if key in HASH_KEYS and isinstance(value, str):
                scan.hashes.append((child, value, context))
            elif key in SOURCE_MAP_KEYS and isinstance(value, dict):
                scan.source_maps.append((child, value, context))
                for name, item in value.items():
                    if isinstance(item, str):
                        scan.hashes.append((f'{child}/{name}', item, context))
            elif key in HASH_MAP_KEYS and isinstance(value, dict):
                for name, item in value.items():
                    if isinstance(item, str):
                        scan.hashes.append((f'{child}/{name}', item, context))
            elif key == 'harness' and isinstance(value, dict) and isinstance(value.get('sha256'), str):
                scan.harnesses.append((child, value))
            walk(value, child, context, scan)
    elif isinstance(node, list):
        for index, item in enumerate(node):
            walk(item, f'{jpath}[{index}]', inside_baseline, scan)


def check_source_map(report, where, mapping, expect_complete):
    """Every key of a source-hash map must resolve to a current source file with that hash."""
    if expect_complete:
        missing = sorted(set(SOURCE_FILES) - set(mapping))
        extra = sorted(set(mapping) - set(SOURCE_FILES))
        report.check(not missing, where, f'sourceSha256 misses SOURCE_FILES keys {missing}')
        report.check(not extra, where, f'sourceSha256 has keys outside SOURCE_FILES {extra}')
    for key, value in mapping.items():
        target = resolve_source(key)
        if target is None:
            report.check(False, f'{where}/{key}', 'cannot map source key to a repository file')
            continue
        actual = sha256(target)
        report.check(value == actual, f'{where}/{key}',
                     f'{target.relative_to(REPO)} sha256={actual} != recorded {value}')


def check_baseline(report, where, node, current_source):
    """A baseline object must stay pre-fix, anchored to its own snapshot, bundle, and command."""
    recorded = node.get('sourceSha256')
    report.check(isinstance(recorded, str) and HEX.match(recorded) is not None, where,
                 f'baseline sourceSha256 is not a full SHA-256: {recorded!r}')
    snapshot = node.get('sourceSnapshot')
    if isinstance(snapshot, dict):
        report.check(snapshot == stamp_record(BASELINE_SOURCE), f'{where}/sourceSnapshot',
                     'baseline source snapshot does not equal the known pre-fix path stamp')
        report.check(snapshot.get('sha256') == recorded, f'{where}/sourceSnapshot',
                     'snapshot sha256 does not match the baseline sourceSha256')
    else:
        report.check(False, f'{where}/sourceSnapshot', 'baseline needs a sourceSnapshot stamp')
    bundle = node.get('bundle')
    report.check(isinstance(bundle, dict) and bundle == stamp_record(BASELINE_BUNDLE), f'{where}/bundle',
                 'baseline bundle does not equal the known pre-fix path stamp')
    command = node.get('command')
    report.check(isinstance(command, str) and command.strip() != '', f'{where}/command',
                 'baseline needs the command that produced its cohort')
    if isinstance(recorded, str) and current_source is not None:
        report.check(recorded != current_source, where,
                     'baseline sourceSha256 equals the current source, so the A/B pair proves nothing')
    report.observe(f'baseline {where}: sourceSha256={recorded} role={node.get("role")}')


def check_file(report, directory, name):
    """Run every provenance check for one acceptance file."""
    path = directory / name
    if not path.is_file():
        report.check(False, name, f'missing file {path}')
        return
    try:
        document = json.loads(path.read_text())
    except json.JSONDecodeError as error:
        report.check(False, name, f'{path} is not JSON: {error}')
        return

    for key in REQUIRED_TOP:
        report.check(key in document, name, f'missing top-level field {key}')
    report.check(document.get('runId') == EXPECTED_RUN_IDS[name], f'{name}/runId',
                 f'runId {document.get("runId")!r} != {EXPECTED_RUN_IDS[name]!r}')

    artifact = sha256(ARTIFACT)
    installed = sha256(INSTALLED)
    harness = sha256(HARNESS)
    head = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=REPO, capture_output=True, text=True)
    current_head = head.stdout.strip() if head.returncode == 0 else None
    report.check(document.get('artifactSha256') == artifact, f'{name}/artifactSha256',
                 f'lib/client.js sha256={artifact} != recorded {document.get("artifactSha256")}')
    report.check(document.get('installedSha256') == installed, f'{name}/installedSha256',
                 f'installed sha256={installed} != recorded {document.get("installedSha256")}')

    sources = document.get('sourceSha256')
    if isinstance(sources, dict):
        report.check(len(sources) > 0, f'{name}/sourceSha256', 'sourceSha256 is empty')
        check_source_map(report, f'{name}/sourceSha256', sources, expect_complete=True)
    else:
        report.check(False, f'{name}/sourceSha256', 'sourceSha256 is not a key-to-hash map')

    scan = Scan()
    walk(document, '', False, scan)
    current_source = sha256(REPO / SOURCE_FILES['inplace-background.ts'])

    for where, value, inside_baseline in scan.hashes:
        report.check(HEX.match(value) is not None, f'{name}/{where}',
                     f'structured hash is not a full SHA-1/SHA-256: {value!r}')
        prefix = stale(value)
        report.check(prefix is None, f'{name}/{where}',
                     f'stale evidence hash {prefix}... is recorded as current')
        if value.startswith(BASELINE_PREFIX) and not inside_baseline:
            report.check(False, f'{name}/{where}',
                         f'pre-fix hash {BASELINE_PREFIX}... outside a declared baseline object')
        if where.endswith('/gitHead'):
            valid_head = isinstance(value, str) and re.fullmatch(r'[0-9a-f]{40}', value) is not None
            if valid_head and value != current_head:
                ancestor = subprocess.run(
                    ['git', 'merge-base', '--is-ancestor', value, current_head or ''],
                    cwd=REPO, capture_output=True, text=True,
                )
                valid_head = ancestor.returncode == 0
            report.check(current_head is not None and valid_head, f'{name}/{where}',
                         f'gitHead {value} is not current HEAD {current_head} or its ancestor')

    for where, mapping, inside_baseline in scan.source_maps:
        if inside_baseline:
            report.observe(f'skipped baseline map {name}/{where}')
            continue
        check_source_map(report, f'{name}/{where}', mapping, expect_complete=False)

    for where, node in scan.baselines:
        check_baseline(report, f'{name}/{where}', node, current_source)

    for where, node in scan.harnesses:
        if isinstance(node.get('path'), str):
            report.check(Path(node['path']) == HARNESS, f'{name}/{where}',
                         f'harness path {node["path"]} is not {HARNESS}')
        report.check(node.get('sha256') == harness, f'{name}/{where}',
                     f'harness sha256={harness} != recorded {node.get("sha256")}')

    referenced = []
    for stamp in scan.stamps:
        node = stamp['node']
        where = f'{name}/{stamp["jsonpath"]}'
        target = Path(node['path'])
        if not target.is_file():
            report.check(False, where, f'referenced file is missing: {target}')
            continue
        referenced.append(mtime_utc(target))
        actual = sha256(target)
        report.check(actual == node['sha256'], where,
                     f'{target} sha256={actual} != recorded {node["sha256"]}')
        info = target.stat()
        report.check(node.get('bytes') == info.st_size, f'{where}/bytes',
                     f'{target} bytes={info.st_size} != recorded {node.get("bytes")}')
        recorded_time = parse_time(str(node.get('mtime', '')))
        report.check(recorded_time is not None, f'{where}/mtime',
                     f'recorded mtime is not ISO-8601: {node.get("mtime")!r}')
        if recorded_time is not None:
            match = TIME.match(str(node.get('mtime', '')))
            digits = len(match.group(3) or '') if match is not None else 0
            actual_time = datetime.fromtimestamp(info.st_mtime, timezone.utc)
            if digits == 0:
                actual_time = actual_time.replace(microsecond=0)
            else:
                factor = 10 ** (6 - min(digits, 6))
                actual_time = actual_time.replace(microsecond=(actual_time.microsecond // factor) * factor)
            report.check(actual_time == recorded_time, f'{where}/mtime',
                         f'{target} mtime={actual_time.isoformat()} != recorded {node.get("mtime")}')
        if stamp['jsonpath'].endswith('/artifact'):
            report.check(target == ARTIFACT, where, f'artifact stamp points at {target}, not {ARTIFACT}')
        if stamp['jsonpath'].endswith('/installed'):
            report.check(target == INSTALLED, where,
                         f'installed stamp points at {target}, not {INSTALLED}')

    floor = [mtime_utc(REPO / relative) for relative in SOURCE_FILES.values()]
    floor += [mtime_utc(ARTIFACT), mtime_utc(INSTALLED), mtime_utc(HARNESS)]
    floor += referenced
    newest = max(floor)
    top_time = parse_time(document.get('generatedAt', ''))
    report.check(top_time is not None, f'{name}/generatedAt',
                 f'generatedAt is not ISO-8601: {document.get("generatedAt")!r}')
    if top_time is not None:
        report.check(top_time >= newest, f'{name}/generatedAt',
                     f'generatedAt {document["generatedAt"]} predates {newest.isoformat()} '
                     '(current source, artifact, installed, harness, or a referenced stamp)')
        report.check(top_time <= datetime.now(timezone.utc), f'{name}/generatedAt',
                     f'generatedAt {document["generatedAt"]} is in the future')
        for where, raw in scan.times:
            if where == '':
                continue
            moment = parse_time(raw)
            report.check(moment is not None, f'{name}/{where}/generatedAt',
                         f'nested generatedAt is not ISO-8601: {raw!r}')
            if moment is None:
                continue
            nested = []
            for stamp in scan.stamps:
                jpath = stamp['jsonpath']
                if jpath != where and not jpath.startswith(f'{where}/'):
                    continue
                target = Path(stamp['node']['path'])
                if target.is_file():
                    nested.append(mtime_utc(target))
            if nested:
                report.check(moment >= max(nested), f'{name}/{where}/generatedAt',
                             f'{raw} predates a stamp it references ({max(nested).isoformat()})')
            report.check(moment <= top_time, f'{name}/{where}/generatedAt',
                         f'{raw} is later than the file generatedAt {document["generatedAt"]}')

    check_domain(report, name, document)


def check_capture_stamps(report, where, captures):
    """Require every fullbook capture stamp and its concrete file path."""
    expected = {f'{page}-{kind}' for page in ('286', '500')
                for kind in ('original', 'baseline', 'baseline2', 'translated', 'patches-only')}
    report.check(isinstance(captures, dict) and set(captures) == expected, where,
                 f'capture stamps must be exactly {sorted(expected)}')
    if not isinstance(captures, dict):
        return
    for key in expected:
        stamp = captures.get(key)
        report.check(isinstance(stamp, dict) and isinstance(stamp.get('path'), str)
                     and isinstance(stamp.get('sha256'), str), f'{where}/{key}',
                     'capture needs a path and sha256 stamp')


def check_domain(report, name, document):
    """The specific numbers each file is cited for."""
    if name.startswith('runtime-sample'):
        captures = (document.get('provenance') or {}).get('captures') or {}
        expected_captures = {str(page): {kind: stamp_record(f'/tmp/bq-r61-probe/r61-card{page}-{kind}.png')
                                        for kind in ('original', 'translated', 'patches-only', 'baseline', 'baseline2')}
                             for page in (1, 2)}
        report.check(captures == expected_captures, f'{name}/provenance/captures',
                     'sample capture stamps do not equal the current r61 path map')
        report.check(set(captures) == {'1', '2'}, f'{name}/provenance/captures',
                     'sample capture pages must be exactly 1 and 2')
        for page in ('1', '2'):
            kinds = captures.get(page)
            report.check(isinstance(kinds, dict), f'{name}/provenance/captures/{page}',
                         'sample page captures are missing')
            if isinstance(kinds, dict):
                report.check(set(kinds) == {'original', 'translated', 'patches-only', 'baseline', 'baseline2'},
                             f'{name}/provenance/captures/{page}', 'sample capture kinds are incomplete')
                for kind in ('original', 'translated', 'patches-only', 'baseline', 'baseline2'):
                    report.check(isinstance(kinds.get(kind), dict), f'{name}/provenance/captures/{page}/{kind}',
                                 'sample capture stamp is missing')
        try:
            source = load_json(SAMPLE_CAPTURE)
            for key in ('before', 'preSwitch', 'postSwitch', 'translated1', 'translated2', 'after', 'returned'):
                report.check(document.get(key) == source.get(key), f'{name}/{key}',
                             'sample section does not equal the current r61 capture')
            gate = load_json(SAMPLE_GATE)
            report.check(document.get('pixelGate') == gate['sample'], f'{name}/pixelGate',
                         'sample pixel gate does not equal the current r61 gate')
            report.check(document.get('pixelGateNegative') == gate['negativeAnchors'],
                         f'{name}/pixelGateNegative', 'sample negative anchors changed')
            report.check(document.get('interaction') == load_json(INTERACTION), f'{name}/interaction',
                         'interaction results changed')
            report.check(document.get('documentSwitch') == load_json(DOCUMENT_SWITCH), f'{name}/documentSwitch',
                         'document switch results changed')
        except (OSError, ValueError, KeyError, json.JSONDecodeError) as error:
            report.check(False, name, f'cannot read current sample sources: {error}')
        pages = document.get('pixelGate')
        if isinstance(pages, list) and pages:
            for page in pages:
                where = f'{name}/pixelGate page {page.get("page")}'
                report.check(page.get('verdict') == 'pass', where,
                             f'verdict is {page.get("verdict")!r}')
                report.check(page.get('patchDifference') == 0, where,
                             f'patchDifference={page.get("patchDifference")}')
                report.check(page.get('outsideDifference') == 0, where,
                             f'outsideDifference={page.get("outsideDifference")}')
            report.observe(f'sample pages {[page.get("page") for page in pages]} '
                           f'patches {[page.get("patchCount") for page in pages]}')
        else:
            report.check(False, f'{name}/pixelGate', 'sample pixel gate is missing or empty')
        anchors = document.get('pixelGateNegative')
        if isinstance(anchors, list) and anchors:
            for anchor in anchors:
                where = f'{name}/pixelGateNegative {anchor.get("id")} page {anchor.get("page")}'
                report.check(anchor.get('detected') is True, where, 'negative anchor was not detected')
                report.check(anchor.get('verdict') == 'fail', where,
                             f'verdict is {anchor.get("verdict")!r}')
            report.observe(f'sample negative anchors {len(anchors)}')
        else:
            report.check(False, f'{name}/pixelGateNegative', 'sample negative anchors are missing')

    elif name.startswith('runtime-fullbook-echo'):
        pages_provenance = document.get('pagesProvenance') or {}
        report.check(pages_provenance.get('runId') == 'r61-fullbook-capture',
                     f'{name}/pagesProvenance/runId', 'fullbook pages lack their current run id')
        capture_log = pages_provenance.get('captureLog') or {}
        report.check(capture_log == stamp_record(FULLBOOK_LOG), f'{name}/pagesProvenance/captureLog',
                     'captureLog stamp does not equal the current r61 log path map')
        report.check(capture_log.get('path') == str(FULLBOOK_LOG),
                     f'{name}/pagesProvenance/captureLog', 'fullbook pages are not from the current r61 log')
        log_time = parse_time(str(capture_log.get('mtime', '')))
        source_time = mtime_utc(REPO / SOURCE_FILES['inplace-background.ts'])
        report.check(log_time is not None and log_time >= source_time,
                     f'{name}/pagesProvenance/captureLog', 'fullbook capture predates the current source')
        try:
            captured_pages = {str(row['page']): row for row in json.loads(FULLBOOK_LOG.read_text())['translated']}
            report.check(document.get('pages') == captured_pages, f'{name}/pages',
                         'pages does not equal the current r61 fullbook log translated rows')
        except (OSError, ValueError, KeyError, json.JSONDecodeError) as error:
            report.check(False, f'{name}/pages', f'cannot read current fullbook log: {error}')
        try:
            gate_source = load_json(FULLBOOK_GATE)
            gate_provenance = gate_source['provenance']
            expected_summary = {key: gate_provenance[key] for key in
                                ('generatedAt', 'gateRoot', 'maskRoot', 'harness', 'sourceHashes', 'captures', 'textMasks')}
            report.check((document.get('provenance') or {}).get('gate') == expected_summary,
                         f'{name}/provenance/gate', 'fullbook gate summary does not equal the current gate provenance')
            text_masks = (expected_summary.get('textMasks') or {})
            report.check(set(text_masks) == {'286', '500'}, f'{name}/provenance/gate/textMasks',
                         'fullbook textMasks must be exactly pages 286 and 500')
            for page in ('286', '500'):
                mask = text_masks.get(page) or {}
                report.check(isinstance(mask.get('aligned'), dict), f'{name}/provenance/gate/textMasks/{page}/aligned',
                             'aligned text mask is missing')
            expected_gate = {str(row['page']): row for row in gate_source['fullbook']}
            report.check(document.get('pixelGate') == expected_gate, f'{name}/pixelGate',
                         'fullbook pixel gate does not equal the current r61 gate')
            report.check(document.get('pixelGateProvenance') == gate_source['provenance'],
                         f'{name}/pixelGateProvenance', 'fullbook gate provenance changed')
            report.check(document.get('pixelGateThresholds') == gate_source['thresholds'],
                         f'{name}/pixelGateThresholds', 'fullbook gate thresholds changed')
            report.check(document.get('pixelGateRule') == gate_source['rule'], f'{name}/pixelGateRule',
                         'fullbook gate rule changed')
            report.check(document.get('pixelGateNegative') == load_json(FULLBOOK_NEGATIVE),
                         f'{name}/pixelGateNegative', 'fullbook negative gate changed')
        except (OSError, ValueError, KeyError, json.JSONDecodeError) as error:
            report.check(False, name, f'cannot read current fullbook gate sources: {error}')
        check_capture_stamps(report, f'{name}/provenance/gate/captures',
                             ((document.get('provenance') or {}).get('gate') or {}).get('captures'))
        check_capture_stamps(report, f'{name}/pixelGateProvenance/captures',
                             (document.get('pixelGateProvenance') or {}).get('captures'))
        check_capture_stamps(report, f'{name}/pixelGateNegative/provenance/captures',
                             ((document.get('pixelGateNegative') or {}).get('provenance') or {}).get('captures'))
        pages = document.get('pixelGate')
        if isinstance(pages, dict) and pages:
            for page, result in pages.items():
                where = f'{name}/pixelGate/{page}'
                for field in ('patchDifference', 'seamDifference', 'nonMaskChange', 'outsideDifference'):
                    report.check(result.get(field) == 0, where, f'{field}={result.get(field)}')
            report.observe(f'fullbook pages {sorted(pages)} '
                           f'patches {sorted(result.get("patchCount") for result in pages.values())}')
            provenance_captures = (document.get('pixelGateProvenance') or {}).get('captures') or {}
            for page, result in pages.items():
                capture = result.get('capture') or {}
                report.check(set(capture) == {'original', 'baseline', 'translated', 'patchesOnly'},
                             f'{name}/pixelGate/{page}/capture', 'capture mirror is incomplete')
                for kind, recorded in capture.items():
                    capture_kind = 'patches-only' if kind == 'patchesOnly' else kind
                    stamp = provenance_captures.get(f'{page}-{capture_kind}') or {}
                    report.check(stamp.get('sha256') == recorded, f'{name}/pixelGate/{page}/capture/{kind}',
                                 'capture hash does not match its provenance stamp')
        else:
            report.check(False, f'{name}/pixelGate', 'fullbook pixel gate is missing or empty')
        negative = document.get('pixelGateNegative')
        if isinstance(negative, dict):
            report.check(negative.get('verdict') == 'fail', f'{name}/pixelGateNegative/verdict',
                         f'negative gate verdict is {negative.get("verdict")!r}')
            rows = negative.get('fullbook')
            changes = [row.get('nonMaskChange') for row in rows] if isinstance(rows, list) else []
            report.check(any(isinstance(value, int) and value > 0 for value in changes),
                         f'{name}/pixelGateNegative/fullbook',
                         f'no page reports nonMaskChange > 0 (got {changes})')
            negative_captures = (negative.get('provenance') or {}).get('captures') or {}
            if isinstance(rows, list):
                for index, row in enumerate(rows):
                    page = str(row.get('page'))
                    capture = row.get('capture') or {}
                    where = f'{name}/pixelGateNegative/fullbook/{index}/capture'
                    report.check(set(capture) == {'original', 'baseline', 'translated', 'patchesOnly'},
                                 where, 'negative capture mirror is incomplete')
                    for kind, recorded in capture.items():
                        capture_kind = 'patches-only' if kind == 'patchesOnly' else kind
                        stamp = negative_captures.get(f'{page}-{capture_kind}') or {}
                        report.check(stamp.get('sha256') == recorded, f'{where}/{kind}',
                                     'negative capture hash does not match its provenance stamp')
            report.observe(f'fullbook negative nonMaskChange {changes}')
        else:
            report.check(False, f'{name}/pixelGateNegative', 'fullbook negative gate is missing')

    elif name.startswith('runtime-background-bench'):
        report.check(document.get('bundle') == stamp_record(BENCH_BUNDLE), f'{name}/bundle',
                     'benchmark bundle is not the known current path stamp')
        try:
            rows = [json.loads(line) for line in BENCH_LOG.read_text().splitlines() if '"medianMs"' in line]
            report.check(len(rows) == 1, f'{name}/benchmark', 'expected one current benchmark row')
            if len(rows) == 1:
                for key in ('node', 'scope', 'pixels', 'medianMs', 'p95Ms', 'maxMs'):
                    report.check(document.get(key) == rows[0].get(key), f'{name}/{key}',
                                 'benchmark value does not equal the current r61 log')
        except (OSError, ValueError, json.JSONDecodeError) as error:
            report.check(False, name, f'cannot read current benchmark log: {error}')

    elif name.startswith('runtime-counterexamples'):
        summary = document.get('testSummary') or {}
        full = summary.get('full') or {}
        focused = summary.get('focused') or {}
        report.check(full.get('passedTests') == 983, f'{name}/testSummary/full',
                     f'passedTests={full.get("passedTests")}')
        report.check(full.get('totalTests') == 983, f'{name}/testSummary/full',
                     f'totalTests={full.get("totalTests")}')
        report.check(full.get('failedTests') == 0, f'{name}/testSummary/full',
                     f'failedTests={full.get("failedTests")}')
        report.check(full.get('passedFiles') == 104, f'{name}/testSummary/full/passedFiles',
                     f'passedFiles={full.get("passedFiles")}')
        report.check(full.get('failedFiles') == 0, f'{name}/testSummary/full/failedFiles',
                     f'failedFiles={full.get("failedFiles")}')
        report.check(focused.get('passed') == 299, f'{name}/testSummary/focused',
                     f'passed={focused.get("passed")}')
        report.check(focused.get('failed') == 0, f'{name}/testSummary/focused',
                     f'failed={focused.get("failed")}')
        report.check((summary.get('build') or {}).get('artifactReproduced') == sha256(ARTIFACT),
                     f'{name}/testSummary/build',
                     'build.artifactReproduced does not equal the current artifact')
        try:
            status = load_json(CHECK_STATUS)
            typecheck = summary.get('typecheck') or {}
            build = summary.get('build') or {}
            report.check(typecheck.get('host') == status['typecheck']['host'] == 0
                         and typecheck.get('client') == status['typecheck']['client'] == 0
                         and typecheck.get('exit') == status['typecheck']['exit'] == 0,
                         f'{name}/testSummary/typecheck', 'typecheck status does not equal the current successful run')
            report.check(build.get('exit') == status['build']['exit'] == 0,
                         f'{name}/testSummary/build/exit', 'build status does not equal the current successful run')
            report.check(typecheck.get('status') == stamp_record(CHECK_STATUS)
                         and build.get('status') == stamp_record(CHECK_STATUS),
                         f'{name}/testSummary/status', 'typecheck/build status stamp changed')
        except (OSError, ValueError, KeyError, json.JSONDecodeError) as error:
            report.check(False, f'{name}/testSummary', f'cannot read current check status: {error}')

        claims = document.get('claims') or {}
        report.check(claims.get('green') == 33, f'{name}/claims', f'green={claims.get("green")}')
        report.check(claims.get('mutationsKilled') == 33, f'{name}/claims',
                     f'mutationsKilled={claims.get("mutationsKilled")}')
        report.check(claims.get('failures') == 0, f'{name}/claims', f'failures={claims.get("failures")}')
        report.check(claims.get('passes') == 210, f'{name}/claims/passes', f'passes={claims.get("passes")}')
        report.observe(f'claims green={claims.get("green")} killed={claims.get("mutationsKilled")} '
                       f'failures={claims.get("failures")}')

        sparse = document.get('sparseAlphaAttribution') or {}
        after = sparse.get('after') or {}
        where = f'{name}/sparseAlphaAttribution/after'
        report.check(after.get('kind') == 'color', where, f'kind is {after.get("kind")!r}')
        match = ALPHA.match(str(after.get('ink', '')))
        if match is None:
            report.check(False, f'{where}/ink', f'ink is not an rgba() colour: {after.get("ink")!r}')
        else:
            alpha = round(float(match.group(1)) * 255)
            report.check(alpha == 12, f'{where}/ink', f'ink alpha is {alpha}/255, not 12/255')
        report.check(sparse.get('insideGlyphBox') is True, f'{name}/sparseAlphaAttribution',
                     'the sparse-alpha probe is not inside the glyph box')
        report.check(sparse.get('sourceColors') == 1, f'{name}/sparseAlphaAttribution',
                     f'sourceColors={sparse.get("sourceColors")}')
        report.check(sparse.get('alphaLevels') == 12, f'{name}/sparseAlphaAttribution',
                     f'alphaLevels={sparse.get("alphaLevels")}')
        report.observe(f'sparse alpha before={(sparse.get("before") or {}).get("kind")} '
                       f'after={after.get("kind")} ink={after.get("ink")}')

        attribution = document.get('unboxedColorAttribution') or {}
        for index, row in enumerate(attribution.get('rows') or []):
            where = f'{name}/unboxedColorAttribution/rows/{index}'
            dump = Path(str(row.get('dumpPath', '')))
            report.check(dump == Path(f'/tmp/bq-r49-fix/dump-{row.get("fixture")}-q1.json'), f'{where}/dumpPath',
                         'color attribution dump path is not the known current path')
            try:
                raster_hash, mask_hash = dump_hashes(dump)
            except (OSError, ValueError, KeyError, json.JSONDecodeError) as error:
                report.check(False, where, f'cannot read dump {dump}: {error}')
                continue
            report.check(row.get('rasterSha256') == raster_hash, f'{where}/rasterSha256',
                         'raster hash does not match the referenced dump')
            report.check(row.get('maskSha256') == mask_hash, f'{where}/maskSha256',
                         'mask hash does not match the referenced dump')

        repeat = document.get('repeatStability') or {}
        report.check(repeat.get('dumpPath') == str(REPEAT_DUMP), f'{name}/repeatStability/dumpPath',
                     'repeat dump path is not the known current path')
        try:
            raster_hash, mask_hash = dump_hashes(Path(str(repeat.get('dumpPath', ''))))
            report.check(repeat.get('rasterSha') == [raster_hash], f'{name}/repeatStability/rasterSha',
                         'repeat raster hashes do not match the referenced dump')
            report.check(repeat.get('maskSha') == [mask_hash], f'{name}/repeatStability/maskSha',
                         'repeat mask hashes do not match the referenced dump')
        except (OSError, ValueError, KeyError, json.JSONDecodeError) as error:
            report.check(False, f'{name}/repeatStability', f'cannot read repeat dump: {error}')
        try:
            repeat_rows = [json.loads(line) for line in Path('/tmp/bq-r61-probe/repeat-r61.log').read_text().splitlines()
                           if line.startswith('{') and 'iteration' in json.loads(line)]
            expected_repeat = {
                'iterations': len(repeat_rows),
                'rasterSha': sorted({row['rasterSha256' if 'rasterSha256' in row else 'rasterSha'] for row in repeat_rows}),
                'maskSha': sorted({row['maskSha'] for row in repeat_rows}),
                'verdicts': [list(item) for item in sorted({tuple(row['verdict']) for row in repeat_rows})],
                'offlineModuleVerdicts': sorted({row['offline'] for row in repeat_rows}),
            }
            for key, value in expected_repeat.items():
                report.check(repeat.get(key) == value, f'{name}/repeatStability/{key}',
                             'repeat stability result does not equal the current r61 log')
            selections = []
            for line in Path('/tmp/bq-r45-audit/selection-drag-r61.log').read_text().splitlines():
                match = re.match(r'(\S+) (\d+) (\d+) (\{.*\})$', line)
                if match:
                    selections.append({'file': match.group(1), 'from': int(match.group(2)), 'to': int(match.group(3)),
                                       'result': json.loads(match.group(4))})
            report.check((document.get('pointer') or {}).get('realMouseSelection') == selections,
                         f'{name}/pointer/realMouseSelection', 'real mouse selection results changed')
        except (OSError, ValueError, KeyError, json.JSONDecodeError) as error:
            report.check(False, name, f'cannot read current repeat or selection sources: {error}')

        fixtures = (document.get('runtimePdfFixtures') or {}).get('fixtures') or {}
        report.check(bool(fixtures), f'{name}/runtimePdfFixtures/fixtures', 'fixture stamps are missing')
        for fixture, stamp in fixtures.items():
            report.check(isinstance(stamp, dict) and isinstance(stamp.get('path'), str)
                         and isinstance(stamp.get('sha256'), str),
                         f'{name}/runtimePdfFixtures/fixtures/{fixture}',
                         'fixture needs a path and sha256 stamp')

        try:
            sparse_source = load_json(SPARSE)
            for key in ('insideGlyphBox', 'sourceColors', 'alphaLevels', 'before', 'after'):
                report.check(sparse.get(key) == sparse_source.get(key), f'{name}/sparseAlphaAttribution/{key}',
                             'sparse-alpha result does not equal the current r61 probe')
            ab_source = [json.loads(line) for line in CLASSIFIER_AB.read_text().splitlines() if line.startswith('{')]
            expected_rows = []
            for row in ab_source:
                expected_rows.append({**row, 'dumpPath': f'/tmp/bq-r49-fix/dump-{row["fixture"]}-q1.json'})
            report.check(attribution.get('rows') == expected_rows, f'{name}/unboxedColorAttribution/rows',
                         'color attribution rows do not equal the current r61 A/B log')
            runtime_source = load_json(RUNTIME_RESULTS)
            expected_fixtures = {name for name in runtime_source if Path(f'/tmp/bq-r45-audit/{name}.pdf').is_file()}
            expected_fixture_map = {name: stamp_record(f'/tmp/bq-r45-audit/{name}.pdf') for name in expected_fixtures}
            report.check(fixtures == expected_fixture_map, f'{name}/runtimePdfFixtures/fixtures',
                         'fixture stamps do not equal the current runtime path map')
            report.check(set(fixtures) == expected_fixtures, f'{name}/runtimePdfFixtures/fixtures',
                         'fixture key set does not equal the current runtime source')
            report.check((document.get('runtimePdfFixtures') or {}).get('results') == runtime_source,
                         f'{name}/runtimePdfFixtures/results', 'runtime fixture results changed')
            report.check((document.get('pointer') or {}).get('completeOverlap') == load_json(POINTER),
                         f'{name}/pointer/completeOverlap', 'complete-overlap pointer results changed')
            report.check((document.get('pointer') or {}).get('partialOverlap') == load_json(POINTER_PARTIAL),
                         f'{name}/pointer/partialOverlap', 'partial-overlap pointer results changed')
            report.check(document.get('sourceGeometry') == load_json(SOURCE_GEOMETRY),
                         f'{name}/sourceGeometry', 'source geometry results changed')
            report.check(document.get('lifecycle') == load_json(LIFECYCLE), f'{name}/lifecycle',
                         'lifecycle results changed')
            driver = load_json('/tmp/bq-r49-fix/final-mount-r61-results.json')['matrices']
            before = load_json('/tmp/bq-r49-fix/matrix-before-r61-results.json')['matrices']
            html = load_json('/tmp/bq-r56-probe/font-matrix-r56.json')
            cohorts = (document.get('fontMatrix') or {}).get('cohorts') or {}
            current = cohorts.get('driver') or {}
            baseline = cohorts.get('before') or {}
            html_cohort = cohorts.get('htmlProbe') or {}
            for key, population in (('han', 'han'), ('latin', 'latin')):
                report.check(current.get(population) == driver[population]['total'],
                             f'{name}/fontMatrix/cohorts/driver/{population}', 'current font cohort total changed')
                report.check(current.get(f'{population}Color') == driver[population]['color'],
                             f'{name}/fontMatrix/cohorts/driver/{population}Color', 'current font cohort color count changed')
                report.check(current.get(f'{population}Refused') == driver[population]['refused'],
                             f'{name}/fontMatrix/cohorts/driver/{population}Refused', 'current font cohort refusal count changed')
                report.check(baseline.get(f'{population}Refused') == before[population]['refused'],
                             f'{name}/fontMatrix/cohorts/before/{population}Refused', 'baseline font cohort refusal count changed')
                report.check(baseline.get(population) == before[population]['total'],
                             f'{name}/fontMatrix/cohorts/before/{population}', 'baseline font cohort total changed')
                report.check(baseline.get(f'{population}RefusedSample') == before[population]['refusedSample'],
                             f'{name}/fontMatrix/cohorts/before/{population}RefusedSample', 'baseline font cohort sample changed')
            report.check(current.get('colorCohort') == driver['color'], f'{name}/fontMatrix/cohorts/driver/colorCohort',
                         'current colored-text cohort changed')
            report.check(html_cohort.get('han') == html['hanMatrix']['cases']
                         and html_cohort.get('hanRefused') == html['hanMatrix']['refusals']
                         and html_cohort.get('latin') == html['latinMatrix']['cases']
                         and html_cohort.get('latinRefused') == html['latinMatrix']['refusals'],
                         f'{name}/fontMatrix/cohorts/htmlProbe', 'HTML font cohort changed')
            matrix = document.get('fontMatrix') or {}
            expected_thin = [{'name': row['name'], 'verdict': row['verdict']['kind']} for row in html['thinRules']]
            expected_color = [{'family': row['family'], 'text': row['text'], 'verdict': row['verdict']['kind'],
                               'css': row['verdict'].get('css')} for row in html['coloredText']]
            report.check(matrix.get('thinRules') == expected_thin, f'{name}/fontMatrix/thinRules',
                         'thin-rule matrix changed')
            report.check(matrix.get('coloredText') == expected_color, f'{name}/fontMatrix/coloredText',
                         'colored-text matrix changed')
            claims_log = Path('/tmp/bq-r61-probe/claims-f-r61.log').read_text()
            report.check(claims.get('green') == len(re.findall(r'^PASS claims:C\d+ 绿$', claims_log, re.M))
                         and claims.get('mutationsKilled') == len(re.findall(r'^PASS claims:C\d+ 变异击杀', claims_log, re.M))
                         and claims.get('failures') == len(re.findall(r'^FAIL', claims_log, re.M))
                         and claims.get('passes') == len(re.findall(r'^PASS', claims_log, re.M)),
                         f'{name}/claims', 'claims counts do not equal the current r61 log')
            for label, log_path in (('full', '/tmp/bq-r61-probe/full-suite-r61.log'),
                                    ('focused', '/tmp/bq-r61-probe/focused-r61.log')):
                text = re.sub(r'\x1b\[[0-9;]*m', '', Path(log_path).read_text())
                files = int(re.search(r'Test Files\s+(\d+) passed \(', text).group(1))
                tests = int(re.search(r'Tests\s+(\d+) passed \(', text).group(1))
                recorded_tests = summary[label].get('passedTests' if label == 'full' else 'passed')
                report.check(summary[label].get('files') == files and recorded_tests == tests,
                             f'{name}/testSummary/{label}', 'test counts do not equal the current r61 log')
                if label == 'full':
                    report.check(summary[label].get('passedFiles') == files
                                 and summary[label].get('failedFiles') == 0
                                 and summary[label].get('failedTests') == 0,
                                 f'{name}/testSummary/full', 'full test file status does not equal the current r61 log')
        except (OSError, ValueError, KeyError, AttributeError, json.JSONDecodeError) as error:
            report.check(False, name, f'cannot read current counterexample sources: {error}')

    elif name.startswith('runtime-text-mask'):
        try:
            runtime_source = load_json(RUNTIME_RESULTS)
            report.check(document.get('results') == runtime_source, f'{name}/results',
                         'text-mask runtime results changed')
            expected_fixtures = {key for key in runtime_source if Path(f'/tmp/bq-r45-audit/{key}.pdf').is_file()}
            expected_fixture_map = {key: stamp_record(f'/tmp/bq-r45-audit/{key}.pdf') for key in expected_fixtures}
            report.check(document.get('fixtures') == expected_fixture_map, f'{name}/fixtures',
                         'text-mask fixture stamps do not equal the current runtime path map')
            report.check(set(document.get('fixtures') or {}) == expected_fixtures, f'{name}/fixtures',
                         'text-mask fixture key set does not equal the current runtime source')
        except (OSError, ValueError, json.JSONDecodeError) as error:
            report.check(False, name, f'cannot read current text-mask results: {error}')
        fixtures = document.get('fixtures') or {}
        report.check(bool(fixtures), f'{name}/fixtures', 'fixture stamps are missing')
        for fixture, stamp in fixtures.items():
            report.check(isinstance(stamp, dict) and isinstance(stamp.get('path'), str)
                         and isinstance(stamp.get('sha256'), str),
                         f'{name}/fixtures/{fixture}', 'fixture needs a path and sha256 stamp')


def validate(directory):
    """Validate every acceptance file in a directory; returns the report."""
    report = Report()
    with tempfile.TemporaryDirectory() as scratch:
        expected_dir = Path(scratch)
        environment = {**os.environ, 'BQ_EVIDENCE_OUT': str(expected_dir),
                       'BQ_EVIDENCE_GENERATED_AT': EXPECTED_GENERATED_AT}
        composed = subprocess.run([sys.executable, str(COMPOSER)], capture_output=True, text=True, env=environment)
        report.check(composed.returncode == 0, 'composer',
                     f'canonical composer failed: {composed.stdout}{composed.stderr}')
        if composed.returncode == 0:
            for name in FILES:
                try:
                    expected = load_json(expected_dir / name)
                    actual = load_json(directory / name)
                    canonical = lambda value: json.dumps(value, ensure_ascii=False, sort_keys=True,
                                                         separators=(',', ':'), allow_nan=False)
                    report.check(canonical(actual) == canonical(expected), name,
                                 'published JSON differs from the canonical current-source composition')
                except (OSError, ValueError, json.JSONDecodeError) as error:
                    report.check(False, name, f'cannot compare canonical composition: {error}')
    for name in FILES:
        check_file(report, directory, name)
    return report


def render(report, directory, stream):
    """Print per-file PASS/FAIL with the concrete file paths, then one summary line."""
    by_file = {name: [item for item in report.failures if item[0].startswith(name)] for name in FILES}
    for name in FILES:
        failures = by_file[name]
        path = directory / name
        if failures:
            print(f'FAIL {name} {path}', file=stream)
            for where, message in failures:
                print(f'     {where}: {message}', file=stream)
        else:
            print(f'PASS {name} {path}', file=stream)
    for message in report.observations:
        print(f'NOTE {message}', file=stream)
    total = len(report.failures)
    failing = len([name for name in FILES if by_file[name]])
    if total:
        print(f'FAIL runtime provenance: {len(FILES) - failing}/{len(FILES)} files pass, '
              f'{total} of {report.checks} checks failed', file=stream)
    else:
        print(f'PASS runtime provenance: {len(FILES)}/{len(FILES)} files, {report.checks} checks', file=stream)
    return total == 0


def selftest():
    """Break a nested hash in a copy and require exit 1, then require the published files to pass."""
    cases = []

    def run_validator(directory):
        completed = subprocess.run(
            [sys.executable, str(Path(__file__).resolve()), '--dir', str(directory)],
            capture_output=True, text=True)
        return completed.returncode, completed.stdout + completed.stderr

    def mutate(name, mutate_fn):
        with tempfile.TemporaryDirectory() as scratch:
            directory = Path(scratch)
            for item in FILES:
                shutil.copyfile(HERE / item, directory / item)
            target = directory / name
            document = json.loads(target.read_text())
            expected = mutate_fn(document)
            target.write_text(json.dumps(document, ensure_ascii=False, indent=2) + '\n')
            code, output = run_validator(directory)
            hit = [line for line in output.splitlines() if expected in line]
            ok = code == 1 and len(hit) == 1
            cases.append((f'mutated {name} {expected}', ok, f'exit={code}, {len(hit)} named failures'))
            if not ok:
                print(output, file=sys.stderr)

    def mutate_alias(name, source, set_path, expected):
        with tempfile.TemporaryDirectory() as scratch:
            directory = Path(scratch)
            for item in FILES:
                shutil.copyfile(HERE / item, directory / item)
            alias = directory / 'same-content-alias'
            alias.symlink_to(source)
            target = directory / name
            document = json.loads(target.read_text())
            set_path(document, str(alias))
            target.write_text(json.dumps(document, ensure_ascii=False, indent=2) + '\n')
            code, output = run_validator(directory)
            hit = [line for line in output.splitlines() if expected in line]
            ok = code == 1 and len(hit) == 1
            cases.append((f'aliased {name} {expected}', ok, f'exit={code}, {len(hit)} named failures'))
            if not ok:
                print(output, file=sys.stderr)

    def break_nested_source(document):
        document['pixelGateProvenance']['sourceHashes']['src/client/reading/inplace-background.ts'] = '0' * 64
        return 'pixelGateProvenance/sourceHashes/src/client/reading/inplace-background.ts'

    def break_nested_stamp(document):
        document['pixelGate']['286']['textMask']['sha256'] = '1' * 64
        return 'pixelGate/286/textMask'

    def break_sample_capture(document):
        del document['provenance']['captures']['1']
        return 'provenance/captures/1'

    def break_capture_mirror(document):
        document['pixelGateProvenance']['captures']['286-original']['sha256'] = '1' * 64
        document['pixelGate']['286']['capture']['original'] = '1' * 64
        return 'pixelGateProvenance/captures/286-original'

    def break_future_time(document):
        document['generatedAt'] = '2099-01-01T00:00:00Z'
        return 'is in the future'

    def break_git_head(document):
        document['pixelGateProvenance']['gitHead'] = '1' * 40
        return 'pixelGateProvenance/gitHead'

    def break_negative_capture(document):
        document['pixelGateNegative']['fullbook'][0]['capture']['original'] = '1' * 64
        return 'pixelGateNegative/fullbook/0/capture/original'

    def break_pages_content(document):
        document['pages']['286']['patches'] = 999
        return 'pages does not equal the current r61 fullbook log'

    def break_baseline_total(document):
        document['fontMatrix']['cohorts']['before']['han'] = 3279
        return 'fontMatrix/cohorts/before/han'

    def break_claims_passes(document):
        document['claims']['passes'] = 209
        return 'claims/passes'

    def break_full_passed_files(document):
        document['testSummary']['full']['passedFiles'] = 103
        return 'testSummary/full/passedFiles'

    def break_full_failed_files(document):
        document['testSummary']['full']['failedFiles'] = 1
        return 'testSummary/full/failedFiles'

    def break_fixture_key(document):
        del document['runtimePdfFixtures']['fixtures']['form-valid']
        return 'fixture key set does not equal'

    def break_capture_log_mtime(document):
        document['pagesProvenance']['captureLog']['mtime'] = '2026-11-27T20:06:00Z'
        return 'pagesProvenance/captureLog/mtime'

    def break_capture_log_bytes(document):
        document['pagesProvenance']['captureLog']['bytes'] = 6197
        return 'pagesProvenance/captureLog/bytes'

    def break_sample_capture_mtime(document):
        document['provenance']['captures']['1']['original']['mtime'] = '2026-11-27T20:00:00Z'
        return 'provenance/captures/1/original/mtime'

    def break_fixture_mtime(document):
        document['runtimePdfFixtures']['fixtures']['form-valid']['mtime'] = '2026-11-27T10:00:00Z'
        return 'runtimePdfFixtures/fixtures/form-valid/mtime'

    def shift_mtime(document, path, delta, milliseconds=False):
        node = document
        for key in path:
            node = node[key]
        precision = 'milliseconds' if milliseconds else 'seconds'
        node['mtime'] = (parse_time(node['mtime']) + delta).isoformat(timespec=precision).replace('+00:00', 'Z')

    def break_sample_next_second(document):
        shift_mtime(document, ['provenance', 'captures', '1', 'original'], timedelta(seconds=1))
        return 'provenance/captures/1/original/mtime'

    def break_textmask_next_millisecond(document):
        shift_mtime(document, ['provenance', 'gate', 'textMasks', '286'], timedelta(milliseconds=1), True)
        return 'provenance/gate/textMasks/286/mtime'

    def break_fullbook_capture_next_millisecond(document):
        shift_mtime(document, ['provenance', 'gate', 'captures', '286-original'], timedelta(milliseconds=1), True)
        return 'provenance/gate/captures/286-original/mtime'

    def break_capture_log_next_second(document):
        shift_mtime(document, ['pagesProvenance', 'captureLog'], timedelta(seconds=1))
        return 'pagesProvenance/captureLog/mtime'

    def break_fixture_next_second(document):
        shift_mtime(document, ['runtimePdfFixtures', 'fixtures', 'sample'], timedelta(seconds=1))
        return 'runtimePdfFixtures/fixtures/sample/mtime'

    def break_textmask_aligned(document):
        del document['provenance']['gate']['textMasks']['286']['aligned']
        return 'provenance/gate'

    def break_textmask_extra_page(document):
        document['provenance']['gate']['textMasks']['999'] = document['provenance']['gate']['textMasks']['286']
        return 'provenance/gate'

    def break_bench_node(document):
        document['node'] = 'v24.22.1'
        return '/node'

    def break_bench_scope(document):
        document['scope'] = document['scope'].replace('400x42', '800x84')
        return '/scope'

    def break_typecheck_status(document):
        document['testSummary']['typecheck']['host'] = 1
        return 'testSummary/typecheck'

    def break_build_status(document):
        document['testSummary']['build']['exit'] = 1
        return 'testSummary/build/exit'

    def break_nested_source_key(document):
        del document['provenance']['sourceSha256']['inplace-background.ts']
        return 'published JSON differs from the canonical current-source composition'

    def break_command(document):
        document['command'] = '/bin/true'
        return 'published JSON differs from the canonical current-source composition'

    def break_claims_log(document):
        document['claims']['log'] = '/tmp/forged-r55.log'
        return 'published JSON differs from the canonical current-source composition'

    def break_sample_mode(document):
        document['mode'] = 'FORGED-r55'
        return 'published JSON differs from the canonical current-source composition'

    def break_sample_rule(document):
        document['pixelGateRule']['borderExemption'] = 'FORGED-r55'
        return 'published JSON differs from the canonical current-source composition'

    def break_fullbook_mode(document):
        document['mode'] = 'FORGED-r55'
        return 'published JSON differs from the canonical current-source composition'

    def break_unsupported_policy(document):
        document['unsupportedPolicy'] = {'forged-r55': True}
        return 'published JSON differs from the canonical current-source composition'

    def break_helper(document):
        document['testSummary']['environment']['helper'] = 'forged-helper@0.0.0'
        return 'published JSON differs from the canonical current-source composition'

    def break_environment_note(document):
        document['testSummary']['environment']['note'] = 'FORGED-r55'
        return 'published JSON differs from the canonical current-source composition'

    def break_generated_at(document):
        document['generatedAt'] = '2026-11-29T10:41:22.280Z'
        return 'published JSON differs from the canonical current-source composition'

    def break_pages_generated_at(document):
        document['pagesProvenance']['generatedAt'] = '2026-11-29T10:41:00.000Z'
        return 'published JSON differs from the canonical current-source composition'

    def break_boolean_to_integer(document):
        document['before']['identity'] = 1
        return 'published JSON differs from the canonical current-source composition'

    def break_zero_to_false(document):
        document['pixelGate'][0]['patchDifference'] = False
        return 'published JSON differs from the canonical current-source composition'

    def break_integer_to_float(document):
        document['fontMatrix']['cohorts']['driver']['han'] = 3280.0
        return 'published JSON differs from the canonical current-source composition'

    mutate('runtime-fullbook-echo-r56.json', break_nested_source)
    mutate('runtime-fullbook-echo-r56.json', break_nested_stamp)
    mutate('runtime-sample-r56.json', break_sample_capture)
    mutate('runtime-fullbook-echo-r56.json', break_capture_mirror)
    mutate('runtime-fullbook-echo-r56.json', break_future_time)
    mutate('runtime-fullbook-echo-r56.json', break_git_head)
    mutate('runtime-fullbook-echo-r56.json', break_negative_capture)
    mutate('runtime-fullbook-echo-r56.json', break_pages_content)
    mutate('runtime-counterexamples-r56.json', break_baseline_total)
    mutate('runtime-counterexamples-r56.json', break_claims_passes)
    mutate('runtime-counterexamples-r56.json', break_full_passed_files)
    mutate('runtime-counterexamples-r56.json', break_full_failed_files)
    mutate('runtime-counterexamples-r56.json', break_fixture_key)
    mutate('runtime-fullbook-echo-r56.json', break_capture_log_mtime)
    mutate('runtime-fullbook-echo-r56.json', break_capture_log_bytes)
    mutate('runtime-sample-r56.json', break_sample_capture_mtime)
    mutate('runtime-counterexamples-r56.json', break_fixture_mtime)
    mutate('runtime-sample-r56.json', break_sample_next_second)
    mutate('runtime-fullbook-echo-r56.json', break_textmask_next_millisecond)
    mutate('runtime-fullbook-echo-r56.json', break_fullbook_capture_next_millisecond)
    mutate('runtime-fullbook-echo-r56.json', break_capture_log_next_second)
    mutate('runtime-counterexamples-r56.json', break_fixture_next_second)
    mutate('runtime-fullbook-echo-r56.json', break_textmask_aligned)
    mutate('runtime-fullbook-echo-r56.json', break_textmask_extra_page)
    mutate('runtime-background-bench-r56.json', break_bench_node)
    mutate('runtime-background-bench-r56.json', break_bench_scope)
    mutate('runtime-counterexamples-r56.json', break_typecheck_status)
    mutate('runtime-counterexamples-r56.json', break_build_status)
    mutate('runtime-sample-r56.json', break_nested_source_key)
    mutate('runtime-background-bench-r56.json', break_command)
    mutate('runtime-counterexamples-r56.json', break_claims_log)
    mutate('runtime-sample-r56.json', break_sample_mode)
    mutate('runtime-sample-r56.json', break_sample_rule)
    mutate('runtime-fullbook-echo-r56.json', break_fullbook_mode)
    mutate('runtime-text-mask-r56.json', break_unsupported_policy)
    mutate('runtime-counterexamples-r56.json', break_helper)
    mutate('runtime-counterexamples-r56.json', break_environment_note)
    mutate('runtime-sample-r56.json', break_generated_at)
    mutate('runtime-fullbook-echo-r56.json', break_pages_generated_at)
    mutate('runtime-sample-r56.json', break_boolean_to_integer)
    mutate('runtime-sample-r56.json', break_zero_to_false)
    mutate('runtime-counterexamples-r56.json', break_integer_to_float)
    mutate_alias('runtime-sample-r56.json', '/tmp/bq-r61-probe/r61-card1-original.png',
                 lambda document, path: document['provenance']['captures']['1']['original'].__setitem__('path', path),
                 'provenance/captures')
    mutate_alias('runtime-fullbook-echo-r56.json', '/tmp/bq-r56-probe/echo-r56-book-286-text-mask.png',
                 lambda document, path: document['provenance']['gate']['textMasks']['286'].__setitem__('path', path),
                 'provenance/gate')
    mutate_alias('runtime-fullbook-echo-r56.json', '/tmp/bq-r56-probe/echo-r56-book-286-original.png',
                 lambda document, path: document['provenance']['gate']['captures']['286-original'].__setitem__('path', path),
                 'provenance/gate')
    mutate_alias('runtime-counterexamples-r56.json', str(BASELINE_SOURCE),
                 lambda document, path: document['fontMatrix']['cohorts']['before']['sourceSnapshot'].__setitem__('path', path),
                 'sourceSnapshot')
    mutate_alias('runtime-counterexamples-r56.json', str(REPEAT_DUMP),
                 lambda document, path: document['repeatStability'].__setitem__('dumpPath', path),
                 'repeatStability/dumpPath')
    mutate_alias('runtime-text-mask-r56.json', '/tmp/bq-r45-audit/form-valid.pdf',
                 lambda document, path: document['fixtures']['form-valid'].__setitem__('path', path),
                 'fixtures')
    mutate_alias('runtime-counterexamples-r56.json', '/tmp/bq-r45-audit/form-valid.pdf',
                 lambda document, path: document['runtimePdfFixtures']['fixtures']['form-valid'].__setitem__('path', path),
                 'runtimePdfFixtures/fixtures')

    code, output = run_validator(HERE)
    cases.append(('published acceptance directory', code == 0, f'exit={code}'))
    if code != 0:
        print(output, file=sys.stderr)

    print('== selftest', file=sys.stderr)
    failed = 0
    for label, ok, detail in cases:
        print(f'{"PASS" if ok else "FAIL"} selftest: {label} ({detail})', file=sys.stderr)
        if not ok:
            failed += 1
    return 0 if failed == 0 else 1


def main(argv):
    """Entry point: verify a directory, or run the selftest."""
    if '--selftest' in argv:
        return selftest()
    directory = HERE
    if '--dir' in argv:
        index = argv.index('--dir')
        if index + 1 >= len(argv):
            print('FAIL usage: --dir needs a directory', file=sys.stderr)
            return 1
        directory = Path(argv[index + 1]).resolve()
    if not directory.is_dir():
        print(f'FAIL {directory} is not a directory', file=sys.stderr)
        return 1
    report = validate(directory)
    ok = render(report, directory, sys.stdout)
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
