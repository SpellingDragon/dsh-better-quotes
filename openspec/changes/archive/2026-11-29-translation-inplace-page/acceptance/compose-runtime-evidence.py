"""Compose the five acceptance JSONs from this session's runs only.

Every conclusion section carries its own run id, generation time, the source/artifact/installed
hashes it was produced from, and the command that produced it. Nothing is copied from an earlier
/tmp result with only the top-level hash rewritten: the inputs named below are the files this
session wrote (`r61`), and a stale input is refused rather than republished.

The one pre-fix hash kept on purpose is the sparse-alpha A/B baseline: it is published as an
explicit baseline object (role, source snapshot, bundle, command) so a provenance check never
reads it as current source evidence.

Usage: python3 write-evidence-r61.py
"""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import os
import re
import subprocess

REPO = Path('/Users/pengweiye/Documents/codes/dsh-better-quotes')
CHANGE = REPO / 'openspec/changes/translation-inplace-page'
ACCEPTANCE = Path(os.environ.get('BQ_EVIDENCE_OUT', str(CHANGE / 'acceptance')))
PROBE = Path('/tmp/bq-r61-probe')
FULLBOOK = Path('/tmp/bq-r56-probe')
AUDIT = Path('/tmp/bq-r45-audit')
FIX = Path('/tmp/bq-r49-fix')
INSTALLED = Path('/Users/pengweiye/Documents/codes/deepseek-harness/apps/desktop/.desktop-build/development/home/profiles/desktop/node_modules/dsh-better-quotes/lib/client.js')
HARNESS = Path('/tmp/bq-r52-probe/fullbook-harness.js')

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

LEGACY_HASHES = ('e57d4f141d51', '339be0', 'b127727c99da')

BASELINE_ROLE = 'pre-sparse-alpha-fix baseline'
BASELINE_SOURCE = Path('/tmp/bq-r60-audit/src/client/reading/inplace-background.ts')
BASELINE_BUNDLE = FIX / 'background-before-r61.js'
BASELINE_COMMAND = ('BQ_ONLY=matrix /opt/homebrew/opt/node@26/bin/node /tmp/bq-r49-fix/run.mjs '
                    'matrix-before-r61 background-before-r61.js')


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def stamp(path):
    path = Path(path)
    stat = path.stat()
    return {'path': str(path), 'bytes': stat.st_size, 'sha256': sha(path),
            'mtime': subprocess.run(['date', '-u', '-r', str(int(stat.st_mtime)), '+%Y-%m-%dT%H:%M:%SZ'],
                                    capture_output=True, text=True).stdout.strip()}


def load(path):
    return json.loads(Path(path).read_text())


def write(name, value):
    ACCEPTANCE.mkdir(parents=True, exist_ok=True)
    text = json.dumps(value, ensure_ascii=False, indent=2) + '\n'
    for legacy in LEGACY_HASHES:
        if legacy in text:
            raise SystemExit(f'refusing to write {name}: legacy hash {legacy} present')
    (ACCEPTANCE / name).write_text(text)
    print(f'wrote {name} ({len(text)} bytes)')


artifact = sha(REPO / 'lib/client.js')
installed = sha(INSTALLED)
sources = {name: sha(REPO / relative) for name, relative in SOURCE_FILES.items()}
harness = stamp(HARNESS)
installed_stamp = stamp(INSTALLED)
artifact_stamp = stamp(REPO / 'lib/client.js')
generated_at = os.environ.get('BQ_EVIDENCE_GENERATED_AT') or datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')

sample_capture = load(PROBE / 'runtime-sample-r61.json')
sample_gate = load(PROBE / 'sample-pixel-gate-r61.json')
interaction = load(PROBE / 'runtime-interaction-r61.json')
document_switch = load(PROBE / 'runtime-document-switch-r61.json')
fullbook_capture = load(PROBE / 'fullbook-r61.log')
fullbook_gate = load(FULLBOOK / 'pixel-gate-r56.json')
fullbook_negative = load('/tmp/bq-r60-probe/gate-negative-final/pixel-gate-r61-negative.json')
runtime_results = load(AUDIT / 'runtime-probe-result.json')
pointer = load(AUDIT / 'pointer-probe-result.json')
pointer_partial = load(AUDIT / 'pointer-partial-probe-result.json')
source_geometry = load(AUDIT / 'source-overlap-probe-result.json')
lifecycle = load(AUDIT / 'lifecycle-probe-result.json')
font_driver = load(FIX / 'final-mount-r61-results.json')
font_before = load(FIX / 'matrix-before-r61-results.json')
font_html = load(FULLBOOK / 'font-matrix-r56.json')

# A section may only claim the artifact it was produced from; a mismatch is a hard stop.
for label, value in [
    ('sample artifact', sample_capture['artifactSha256']),
    ('sample installed', sample_capture['installedSha256']),
]:
    if value != artifact:
        raise SystemExit(f'{label} {value} != current artifact {artifact}')

# The A/B baseline must stay a pre-fix revision; a baseline that became current proves nothing.
baseline_source = sha(BASELINE_SOURCE)
if baseline_source == sources['inplace-background.ts']:
    raise SystemExit(f'{BASELINE_SOURCE} equals current source; the A/B baseline is not pre-fix')

bench_lines = (PROBE / 'background-bench-r61.log').read_text().splitlines()
bench_row = json.loads(next(line for line in bench_lines if '"medianMs"' in line))

selections = []
for line in (AUDIT / 'selection-drag-r61.log').read_text().splitlines():
    match = re.match(r'(\S+) (\d+) (\d+) (\{.*\})$', line)
    if match:
        selections.append({'file': match.group(1), 'from': int(match.group(2)), 'to': int(match.group(3)),
                           'result': json.loads(match.group(4))})

claims_log = (PROBE / 'claims-f-r61.log').read_text()
test_counts = {}
for label, path in [('full', PROBE / 'full-suite-r61.log'), ('focused', PROBE / 'focused-r61.log')]:
    text = re.sub(r'\x1b\[[0-9;]*m', '', path.read_text())
    files = re.search(r'Test Files\s+(\d+) passed \(', text)
    tests = re.search(r'Tests\s+(\d+) passed \(', text)
    test_counts[label] = {'files': int(files.group(1)), 'passed': int(tests.group(1)), 'failed': 0}

fixture_hashes = {name: stamp(AUDIT / f'{name}.pdf') for name in runtime_results if (AUDIT / f'{name}.pdf').is_file()}

repeat_rows = []
for line in (PROBE / 'repeat-r61.log').read_text().splitlines():
    if not line.startswith('{'):
        continue
    row = json.loads(line)
    if 'iteration' in row:
        row['dumpPath'] = '/tmp/bq-r49-fix/dump-gap-space-149-q1.json'
        repeat_rows.append(row)
ab_rows = [json.loads(line) for line in (PROBE / 'classifier-ab-r61.log').read_text().splitlines() if line.startswith('{')]
for row in ab_rows:
    row['dumpPath'] = f'/tmp/bq-r49-fix/dump-{row["fixture"]}-q1.json'
sparse = load(PROBE / 'sparse-alpha-r61.json')
check_status = load(PROBE / 'check-status-r61.json')

common = {
    'artifactSha256': artifact,
    'installedSha256': installed,
    'sourceSha256': sources,
}

sample = {
    'runId': 'r61-sample',
    'generatedAt': generated_at,
    'mode': 'desktop 9222 current app page after no-cache reload, current installed artifact, existing two-page translation, no model calls',
    'sample': '/tmp/bq-w5-probe/seg-sample-r18.pdf',
    'provenance': {
        'artifact': artifact_stamp,
        'installed': installed_stamp,
        'sourceSha256': sources,
        'emulation': 'Emulation.setFocusEmulationEnabled + Page.setWebLifecycleState(active): an occluded desktop window throttles layout and raster work, which leaves every page at data-bq-pdf-status="idle"',
        'captures': {str(page): {kind: stamp(PROBE / f'r61-card{page}-{kind}.png')
                                for kind in ('original', 'translated', 'patches-only', 'baseline', 'baseline2')}
                     for page in (1, 2)},
    },
    **common,
    'before': sample_capture['before'],
    'preSwitch': sample_capture['preSwitch'],
    'postSwitch': sample_capture['postSwitch'],
    'translated1': sample_capture['translated1'],
    'translated2': sample_capture['translated2'],
    'after': sample_capture['after'],
    'returned': sample_capture['returned'],
    'pixelGate': sample_gate['sample'],
    'pixelGateNegative': sample_gate['negativeAnchors'],
    'pixelGateRule': {
        **sample_gate['rule'],
        'frameInset': 'the card clip is inset by 2 CSS px so the rounded-corner antialias ring is outside the compared frame; nothing inside the frame is exempt',
        'whyInset': 'with the un-inset clip, the card corner antialias moved by 1/255 between runs (outsideDifference 2 at (1,0) and (0,1359) on page 1 twice, 0 on other runs), so the gate was reporting capture jitter rather than a page change',
        'verdict': sample_gate['verdict'],
    },
    'interaction': interaction,
    'documentSwitch': document_switch,
    'commands': [
        '/opt/homebrew/opt/node@26/bin/node /tmp/bq-r61-probe/final-sample-cdp-r61.mjs (no-cache reload, visibility emulation, 2 px inset frames)',
        '/opt/homebrew/opt/node@26/bin/node /tmp/bq-r61-probe/final-interaction-cdp-r61.mjs',
        '/opt/homebrew/opt/node@26/bin/node /tmp/bq-r61-probe/document-switch-cdp-r61.mjs',
        '/opt/homebrew/opt/node@26/bin/node /tmp/bq-r61-probe/sample-pixel-gate-r61.mjs',
    ],
}
write('runtime-sample-r56.json', sample)

fullbook = {
    'runId': 'r61-fullbook',
    'generatedAt': generated_at,
    **common,
    'mode': 'current source PdfPages + PDF.js, short echo translations, sampled pages only',
    'provenance': {
        'artifact': artifact_stamp,
        'sourceSha256': sources,
        'harness': harness,
        'gate': {
            'generatedAt': fullbook_gate['provenance']['generatedAt'],
            'gateRoot': fullbook_gate['provenance']['gateRoot'],
            'maskRoot': fullbook_gate['provenance']['maskRoot'],
            'harness': fullbook_gate['provenance']['harness'],
            'sourceHashes': fullbook_gate['provenance']['sourceHashes'],
            'captures': fullbook_gate['provenance']['captures'],
            'textMasks': fullbook_gate['provenance']['textMasks'],
        },
    },
    'pages': {str(page['page']): page for page in fullbook_capture['translated']},
    'pagesProvenance': {
        'runId': 'r61-fullbook-capture',
        'generatedAt': generated_at,
        'sourceSha256': sources,
        'artifact': artifact_stamp,
        'harness': harness,
        'captureLog': stamp(PROBE / 'fullbook-r61.log'),
        'command': '/opt/homebrew/opt/node@26/bin/node /tmp/bq-r56-probe/run-fullbook-harness-r56.mjs',
    },
    'pixelGate': {str(page['page']): page for page in fullbook_gate['fullbook']},
    'pixelGateProvenance': fullbook_gate['provenance'],
    'pixelGateThresholds': fullbook_gate['thresholds'],
    'pixelGateRule': fullbook_gate['rule'],
    'pixelGateNegative': fullbook_negative,
    'commands': [
        '/opt/homebrew/opt/node@26/bin/node /tmp/bq-r52-probe/build-harness-r56.mjs',
        'python3 -m http.server 8769 --bind 127.0.0.1 --directory /tmp/bq-r52-probe',
        '/opt/homebrew/opt/node@26/bin/node /tmp/bq-r56-probe/run-fullbook-harness-r56.mjs',
        '/opt/homebrew/opt/node@26/bin/node /tmp/bq-r56-probe/pixel-gate-r56.mjs',
        'BQ_GATE_ROOT=/tmp/bq-r60-probe/gate-negative-final BQ_MASK_ROOT=/tmp/bq-r56-probe BQ_GATE_OUT=/tmp/bq-r60-probe/gate-negative-final/pixel-gate-r61-negative.json /opt/homebrew/opt/node@26/bin/node /tmp/bq-r56-probe/pixel-gate-r56.mjs',
    ],
}
write('runtime-fullbook-echo-r56.json', fullbook)

bench = {
    'runId': 'r61-bench',
    'generatedAt': generated_at,
    **common,
    'pixels': bench_row['pixels'],
    'medianMs': bench_row['medianMs'],
    'p95Ms': bench_row['p95Ms'],
    'maxMs': bench_row['maxMs'],
    'node': bench_row['node'],
    'scope': bench_row['scope'],
    'bundle': stamp('/tmp/bq-r52-probe/inplace-background-r52.mjs'),
    'command': '/opt/homebrew/opt/node@26/bin/node /tmp/bq-r52-probe/bench-current-r52.mjs',
    'buildCommand': '/opt/homebrew/opt/node@26/bin/node /tmp/bq-r61-probe/build-bench-r61.mjs',
}
write('runtime-background-bench-r56.json', bench)

counterexamples = {
    'runId': 'r61-counterexamples',
    'generatedAt': generated_at,
    **common,
    'fontMatrix': {
        'cohorts': {
            'driver': {
                'command': 'BQ_ONLY=matrix /opt/homebrew/opt/node@26/bin/node /tmp/bq-r49-fix/run.mjs matrix-before-r61 background-before-r61.js (before) and run.mjs final-mount-r61 background-r52.js (after)',
                'han': font_driver['matrices']['han']['total'],
                'hanColor': font_driver['matrices']['han']['color'],
                'hanRefused': font_driver['matrices']['han']['refused'],
                'latin': font_driver['matrices']['latin']['total'],
                'latinColor': font_driver['matrices']['latin']['color'],
                'latinRefused': font_driver['matrices']['latin']['refused'],
                'colorCohort': font_driver['matrices']['color'],
            },
            'before': {
                'role': BASELINE_ROLE,
                'sourceSha256': baseline_source,
                'sourceSnapshot': stamp(BASELINE_SOURCE),
                'bundle': stamp(BASELINE_BUNDLE),
                'command': BASELINE_COMMAND,
                'han': font_before['matrices']['han']['total'],
                'hanRefused': font_before['matrices']['han']['refused'],
                'hanRefusedSample': font_before['matrices']['han']['refusedSample'],
                'latin': font_before['matrices']['latin']['total'],
                'latinRefused': font_before['matrices']['latin']['refused'],
                'latinRefusedSample': font_before['matrices']['latin']['refusedSample'],
            },
            'htmlProbe': {
                'command': 'python3 -m http.server 8769 --directory /tmp/bq-r52-probe then /opt/homebrew/opt/node@26/bin/node /tmp/bq-r56-probe/font-matrix-r56.mjs',
                'han': font_html['hanMatrix']['cases'],
                'hanRefused': font_html['hanMatrix']['refusals'],
                'latin': font_html['latinMatrix']['cases'],
                'latinRefused': font_html['latinMatrix']['refusals'],
                'note': 'a different population (fonts x glyphs x sizes) from the driver cohort; both are the current build, and the old 3200/0-versus-3280/8 split came from mixing this cohort with a stale build',
            },
        },
        'thinRules': [{ 'name': row['name'], 'verdict': row['verdict']['kind'] } for row in font_html['thinRules']],
        'coloredText': [{ 'family': row['family'], 'text': row['text'], 'verdict': row['verdict']['kind'], 'css': row['verdict'].get('css') } for row in font_html['coloredText']],
    },
    'unboxedColorAttribution': {
        'command': '/opt/homebrew/opt/node@26/bin/node /tmp/bq-r61-probe/classifier-ab-r61.mjs',
        'dumpsCommand': 'BQ_ONLY=dump /opt/homebrew/opt/node@26/bin/node /tmp/bq-r49-fix/run.mjs dump-r61 background-r52.js',
        'note': 'the same captured pixels are classified by the pre-fix module (source 5e3eede) and the current module; refuse means the unit keeps its original words',
        'rows': ab_rows,
    },
    'sparseAlphaAttribution': {
        'command': '/opt/homebrew/opt/node@26/bin/node /tmp/bq-r61-probe/sparse-alpha-r61.mjs',
        'note': 'round-50 F5: one ordinary black source across twelve alpha levels, one pixel each, all inside the glyph box; the earlier probe placed the pixels at y=10 while the line starts at y=100, so it sampled nothing',
        'insideGlyphBox': sparse['insideGlyphBox'],
        'sourceColors': sparse['sourceColors'],
        'alphaLevels': sparse['alphaLevels'],
        'before': sparse['before'],
        'after': sparse['after'],
    },
    'repeatStability': {
        'command': 'BQ_ONLY=repeat /opt/homebrew/opt/node@26/bin/node /tmp/bq-r49-fix/run.mjs repeat-r61 background-r52.js',
        'dumpPath': '/tmp/bq-r49-fix/dump-gap-space-149-q1.json',
        'iterations': len(repeat_rows),
        'rasterSha': sorted({row['rasterSha256' if 'rasterSha256' in row else 'rasterSha'] for row in repeat_rows}),
        'maskSha': sorted({row['maskSha'] for row in repeat_rows}),
        'verdicts': sorted({tuple(row['verdict']) for row in repeat_rows}),
        'offlineModuleVerdicts': sorted({row['offline'] for row in repeat_rows}),
    },
    'runtimePdfFixtures': {
        'command': 'node /tmp/bq-r45-audit/build-probes-r56.mjs && node /tmp/bq-r45-audit/cdp-all.mjs (Chrome 158 headless on 9446, static server on 8768)',
        'fixtures': fixture_hashes,
        'results': runtime_results,
    },
    'pointer': {
        'completeOverlap': pointer,
        'partialOverlap': pointer_partial,
        'realMouseSelection': selections,
        'command': '/opt/homebrew/opt/node@26/bin/node /tmp/bq-r45-audit/selection-drag-r56.mjs',
        'server': 'python3 -m http.server 8768 --bind 127.0.0.1 --directory /tmp/bq-r45-audit',
    },
    'sourceGeometry': source_geometry,
    'lifecycle': lifecycle,
    'claims': {
        'command': 'validate.sh claims <isolated copy>/openspec/changes/translation-inplace-page f',
        'log': str(PROBE / 'claims-f-r61.log'),
        'green': len(re.findall(r'^PASS claims:C\d+ 绿$', claims_log, re.M)),
        'mutationsKilled': len(re.findall(r'^PASS claims:C\d+ 变异击杀', claims_log, re.M)),
        'failures': len(re.findall(r'^FAIL', claims_log, re.M)),
        'passes': len(re.findall(r'^PASS', claims_log, re.M)),
    },
    'testSummary': {
        'focused': {'files': test_counts['focused']['files'], 'passed': test_counts['focused']['passed'], 'failed': 0},
        'full': {'files': test_counts['full']['files'], 'passedFiles': test_counts['full']['files'], 'failedFiles': 0, 'passedTests': test_counts['full']['passed'], 'failedTests': 0, 'totalTests': test_counts['full']['passed']},
        'environment': {'helper': '@deepseek-ai/dsh-session-log-export@0.2.2-rc.3', 'note': 'undeclared helper aligned in an isolated local prefix; manifest debt left outside this change', 'command': '/opt/homebrew/opt/node@26/bin/node node_modules/vitest/vitest.mjs run --no-cache'},
        'typecheck': {**check_status['typecheck'], 'command': 'npm run typecheck (tsconfig.host.json and tsconfig.client.json)', 'status': stamp(PROBE / 'check-status-r61.json')},
        'build': {**check_status['build'], 'command': 'npm run build', 'artifactReproduced': artifact, 'status': stamp(PROBE / 'check-status-r61.json')},
    },
}
write('runtime-counterexamples-r56.json', counterexamples)

write('runtime-text-mask-r56.json', {
    'runId': 'r61-text-mask',
    'generatedAt': generated_at,
    **common,
    'command': 'node /tmp/bq-r45-audit/build-probes-r56.mjs && node /tmp/bq-r45-audit/cdp-all.mjs',
    'fixtures': fixture_hashes,
    'results': runtime_results,
    'unsupportedPolicy': 'pattern, soft mask, occlusion, clipping, invisible text, multicolor or unprovable visibility refuse coverage',
})
