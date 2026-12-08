import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// The config plugin is plain JS; pull out the internals it exposes for testing.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { _internals } = require('../plugins/withWavesWidgets.js');

type Tap = { id: string; target: string; requestCode: number };
type Widget = {
  className: string;
  key: string;
  label: string;
  description: string;
  info: { cellsW: number; cellsH: number };
};

const { WIDGETS, VOICE, RETIRED, STRINGS, tapsOf } = _internals as {
  WIDGETS: Widget[];
  VOICE: string;
  RETIRED: { className: string; key: string }[];
  STRINGS: Record<string, string>;
  tapsOf: (w: Widget) => Tap[];
};
const { addReceivers, addVoiceActivity, addScanTile, writeNativeSources } = _internals as {
  addScanTile: (m: unknown) => { manifest: { application: { service?: unknown[] }[] } };
  addReceivers: (m: unknown) => { manifest: { application: { receiver?: unknown[] }[] } };
  addVoiceActivity: (m: unknown) => { manifest: { application: { activity?: unknown[] }[] } };
  writeNativeSources: (projectRoot: string, pkg: string) => void;
};

const PKG = 'app.waves.mobile';

type Receiver = {
  $: Record<string, string>;
  'intent-filter': { action: { $: Record<string, string> }[] }[];
  'meta-data': { $: Record<string, string> }[];
};

/** A minimal parsed AndroidManifest, the shape expo's manifest mods pass around. */
function emptyManifest(receiver: unknown[] = []) {
  return {
    manifest: {
      $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android', package: PKG },
      application: [{ $: { 'android:name': '.MainApplication' }, receiver }],
    },
  };
}

describe('withWavesWidgets — the widgets', () => {
  it('ships exactly the Speak & Add (2x1) and Speak (1x1) widgets', () => {
    expect(WIDGETS.map((w) => w.key)).toEqual(['speakadd', 'voiceonly']);
    expect(WIDGETS.map((w) => [w.info.cellsW, w.info.cellsH])).toEqual([
      [2, 1],
      [1, 1],
    ]);
  });

  it('Speak & Add: Speak launches the voice trampoline, Add opens quick add; Speak: the whole widget launches it', () => {
    const targets = (key: string) =>
      Object.fromEntries(tapsOf(WIDGETS.find((w) => w.key === key)!).map((t) => [t.id, t.target]));
    expect(targets('speakadd')).toMatchObject({
      widget_speak: VOICE,
      widget_add: 'waves:///capture?src=widget',
    });
    // The trampoline hands over a fresh `heard` + `hn` nonce per tap, so a warm
    // voice screen re-runs; a bare `waves:///voice` link would not.
    expect(targets('voiceonly')).toEqual({ widget_root: VOICE, widget_voice: VOICE });
  });

  it('retires the compact, action-grid and search widgets, so a placed one is removed, not broken', () => {
    const retired = RETIRED.map((w) => w.className);
    for (const name of ['WavesCompactWidget', 'WavesHomeWidget', 'WavesSearchWidget']) {
      expect(retired).toContain(name);
      expect(WIDGETS.map((w) => w.className)).not.toContain(name);
    }
  });

  it('never reuses a PendingIntent request code', () => {
    const codes = WIDGETS.flatMap((w) => tapsOf(w).map((t) => t.requestCode));
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe('withWavesWidgets — manifest', () => {
  it('adds one exported receiver per widget, each wired to its provider xml', () => {
    const out = addReceivers(emptyManifest());
    const receivers = out.manifest.application[0].receiver as Receiver[];
    expect(receivers).toHaveLength(WIDGETS.length);

    for (const widget of WIDGETS) {
      const receiver = receivers.find((r) => r.$['android:name'] === `.widget.${widget.className}`);
      expect(receiver, `receiver for ${widget.className}`).toBeTruthy();
      expect(receiver!.$['android:exported']).toBe('true');
      expect(receiver!.$['android:label']).toMatch(/^@string\/waves_widget_/);
      expect(receiver!['intent-filter'][0].action[0].$['android:name']).toBe(
        'android.appwidget.action.APPWIDGET_UPDATE',
      );
      expect(receiver!['meta-data'][0].$['android:resource']).toBe(
        `@xml/widget_${widget.key}_info`,
      );
    }
  });

  it('is idempotent — a second prebuild does not duplicate receivers', () => {
    const manifest = emptyManifest();
    addReceivers(manifest);
    const out = addReceivers(manifest);
    expect(out.manifest.application[0].receiver).toHaveLength(WIDGETS.length);
  });

  it('drops the retired receivers a non-clean prebuild would otherwise keep', () => {
    const stale = RETIRED.map((w) => ({ $: { 'android:name': `.widget.${w.className}` } }));
    const other = { $: { 'android:name': '.SomethingElse' } };
    const out = addReceivers(emptyManifest([...stale, other]));
    const names = (out.manifest.application[0].receiver as Receiver[]).map(
      (r) => r.$['android:name'],
    );
    for (const w of RETIRED) expect(names).not.toContain(`.widget.${w.className}`);
    expect(names).toContain('.SomethingElse');
  });

  it('registers the voice trampoline once, unexported', () => {
    const manifest = emptyManifest();
    addVoiceActivity(manifest);
    const out = addVoiceActivity(manifest);
    const activities = out.manifest.application[0].activity as { $: Record<string, string> }[];
    expect(activities).toHaveLength(1);
    expect(activities[0].$['android:name']).toBe('.widget.VoiceCaptureActivity');
    expect(activities[0].$['android:exported']).toBe('false');
  });

  it('registers the scan tile once, bindable only by the system', () => {
    const manifest = emptyManifest();
    addScanTile(manifest);
    const services = addScanTile(manifest).manifest.application[0].service as {
      $: Record<string, string>;
    }[];
    expect(services).toHaveLength(1);
    expect(services[0].$['android:name']).toBe('.widget.ScanTileService');
    expect(services[0].$['android:permission']).toBe('android.permission.BIND_QUICK_SETTINGS_TILE');
  });
});

describe('withWavesWidgets — emitted native sources', () => {
  const root = mkdtempSync(join(tmpdir(), 'waves-widgets-'));
  const main = join(root, 'android', 'app', 'src', 'main');
  const kotlinDir = join(main, 'java', ...PKG.split('.'), 'widget');
  // A stale 1x1 widget from an older prebuild, which this one must clear away.
  mkdirSync(join(main, 'res', 'layout'), { recursive: true });
  writeFileSync(join(main, 'res', 'layout', 'widget_quick.xml'), '<LinearLayout />');
  mkdirSync(kotlinDir, { recursive: true });
  writeFileSync(join(kotlinDir, 'QuickExpenseWidget.kt'), '// stale');
  writeFileSync(join(kotlinDir, 'WavesHomeWidget.kt'), '// stale');
  writeFileSync(join(main, 'res', 'layout', 'widget_home.xml'), '<LinearLayout />');
  // The Search widget, as a build before its removal left it.
  writeFileSync(join(kotlinDir, 'WavesSearchWidget.kt'), '// stale');
  writeFileSync(join(main, 'res', 'layout', 'widget_search.xml'), '<LinearLayout />');
  mkdirSync(join(main, 'res', 'xml'), { recursive: true });
  writeFileSync(join(main, 'res', 'xml', 'widget_search_info.xml'), '<appwidget-provider />');
  mkdirSync(join(main, 'res', 'drawable'), { recursive: true });
  writeFileSync(join(main, 'res', 'drawable', 'widget_chip.xml'), '<shape />');
  writeFileSync(join(main, 'res', 'drawable', 'ic_widget_food.xml'), '<vector />');
  writeNativeSources(root, PKG);
  const read = (p: string) => readFileSync(join(main, p), 'utf8');

  it('writes a provider-info, layout, and Kotlin provider per widget', () => {
    for (const widget of WIDGETS) {
      expect(existsSync(join(main, 'res', 'xml', `widget_${widget.key}_info.xml`))).toBe(true);
      expect(existsSync(join(main, 'res', 'layout', `widget_${widget.key}.xml`))).toBe(true);
      expect(existsSync(join(kotlinDir, `${widget.className}.kt`))).toBe(true);
    }
  });

  it('removes the retired widgets left behind by an older prebuild', () => {
    expect(existsSync(join(main, 'res', 'layout', 'widget_quick.xml'))).toBe(false);
    expect(existsSync(join(kotlinDir, 'QuickExpenseWidget.kt'))).toBe(false);
    expect(existsSync(join(kotlinDir, 'WavesHomeWidget.kt'))).toBe(false);
    expect(existsSync(join(main, 'res', 'layout', 'widget_home.xml'))).toBe(false);
    expect(existsSync(join(kotlinDir, 'WavesSearchWidget.kt'))).toBe(false);
    expect(existsSync(join(main, 'res', 'layout', 'widget_search.xml'))).toBe(false);
    expect(existsSync(join(main, 'res', 'xml', 'widget_search_info.xml'))).toBe(false);
    expect(existsSync(join(main, 'res', 'drawable', 'widget_chip.xml'))).toBe(false);
    expect(existsSync(join(main, 'res', 'drawable', 'ic_widget_food.xml'))).toBe(false);
  });

  it('each provider info sizes its cells, previews its own layout, and describes itself', () => {
    for (const widget of WIDGETS) {
      const info = read(join('res', 'xml', `widget_${widget.key}_info.xml`));
      expect(info).toContain(`android:targetCellWidth="${widget.info.cellsW}"`);
      expect(info).toContain(`android:targetCellHeight="${widget.info.cellsH}"`);
      expect(info).toContain(`android:previewLayout="@layout/widget_${widget.key}"`);
      expect(info).toContain(`android:initialLayout="@layout/widget_${widget.key}"`);
      expect(info).toContain(`android:description="${widget.description}"`);
      expect(info).toContain('android:minWidth=');
      expect(info).toContain('android:minHeight=');
      expect(info).toContain('home_screen');
    }
  });

  it('every layout uses only RemoteViews-safe views on the dark card', () => {
    const allowed = new Set(['LinearLayout', 'FrameLayout', 'ImageView', 'TextView']);
    for (const widget of WIDGETS) {
      const layout = read(join('res', 'layout', `widget_${widget.key}.xml`));
      const tags = [...layout.matchAll(/<([A-Za-z.]+)[\s>]/g)].map((m) => m[1]);
      for (const tag of tags) expect(allowed, `${widget.key}: <${tag}>`).toContain(tag);
      expect(layout).toContain('@+id/widget_root');
      expect(layout).toContain('@drawable/widget_dark_card');
    }
  });

  it('every tap target exists in its layout and is wired in its provider', () => {
    for (const widget of WIDGETS) {
      const layout = read(join('res', 'layout', `widget_${widget.key}.xml`));
      const kotlin = readFileSync(join(kotlinDir, `${widget.className}.kt`), 'utf8');
      expect(kotlin).toContain(`package ${PKG}.widget`);
      expect(kotlin).toContain(`R.layout.widget_${widget.key}`);
      expect(kotlin).toContain('FLAG_IMMUTABLE');
      for (const tap of tapsOf(widget)) {
        expect(layout).toContain(`@+id/${tap.id}`);
        expect(kotlin).toContain(`R.id.${tap.id}`);
        if (tap.target === VOICE) expect(kotlin).toContain('VoiceCaptureActivity::class.java');
        else expect(kotlin).toContain(`deepLink(context, "${tap.target}")`);
      }
    }
  });

  it('every @string a layout or provider info names is defined', () => {
    const strings = read(join('res', 'values', 'waves_widget_strings.xml'));
    for (const name of Object.keys(STRINGS)) expect(strings).toContain(`name="${name}"`);
    for (const widget of WIDGETS) {
      const files = [
        read(join('res', 'layout', `widget_${widget.key}.xml`)),
        read(join('res', 'xml', `widget_${widget.key}_info.xml`)),
        widget.label,
      ];
      for (const file of files) {
        for (const [, name] of file.matchAll(/@string\/(\w+)/g)) {
          expect(STRINGS, `@string/${name}`).toHaveProperty(name);
        }
      }
    }
    expect(strings).not.toContain('What did you spend on?');
  });

  it('every @drawable and @color it names is emitted, in light and dark', () => {
    const light = read(join('res', 'values', 'waves_widget_colors.xml'));
    const dark = read(join('res', 'values-night', 'waves_widget_colors.xml'));
    expect(light).toContain('#0A66C2');
    for (const widget of WIDGETS) {
      const layout = read(join('res', 'layout', `widget_${widget.key}.xml`));
      for (const [, name] of layout.matchAll(/@drawable\/(\w+)/g)) {
        expect(existsSync(join(main, 'res', 'drawable', `${name}.xml`)), name).toBe(true);
      }
      for (const [, name] of layout.matchAll(/@color\/(\w+)/g)) {
        expect(light).toContain(`name="${name}"`);
        expect(dark).toContain(`name="${name}"`);
      }
    }
  });

  it('the voice trampoline recognises speech, saves it for Review and stays on the home screen', () => {
    const kotlin = readFileSync(join(kotlinDir, 'VoiceCaptureActivity.kt'), 'utf8');
    expect(kotlin).toContain('RecognizerIntent.ACTION_RECOGNIZE_SPEECH');
    expect(kotlin).toContain('EXTRA_PREFER_OFFLINE');
    // The sentence goes into the app's private files dir, never on a link…
    expect(kotlin).toContain('File(filesDir, "widget-voice")');
    expect(kotlin).toContain('tmp.renameTo(File(dir, "$id.json"))');
    expect(kotlin).toContain('R.string.waves_widget_voice_saved');
    // …and the success path finishes without starting the app.
    const result = kotlin.slice(
      kotlin.indexOf('override fun onActivityResult'),
      kotlin.indexOf('/** Write one drop'),
    );
    expect(result).toContain('if (drop(heard.take(MAX_HEARD)))');
    expect(result.indexOf('Toast.makeText')).toBeLessThan(result.indexOf('openApp(heard)'));
    expect(result.trimEnd()).toMatch(/finish\(\)\s*\}$/);
    // Only a phone with no speech service (or an unwritable folder) still opens the app.
    expect(kotlin).toContain('waves:///voice?src=widget');
    expect(kotlin).toContain('setPackage(packageName)');
  });

  it('the voice trampoline waits through a pause before it stops listening', () => {
    const kotlin = readFileSync(join(kotlinDir, 'VoiceCaptureActivity.kt'), 'utf8');
    const intent = kotlin.slice(
      kotlin.indexOf('val recognize'),
      kotlin.indexOf('startActivityForResult'),
    );
    expect(intent).toContain(
      'EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, COMPLETE_SILENCE_MS',
    );
    expect(intent).toMatch(
      /EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS,\s*POSSIBLY_COMPLETE_SILENCE_MS/,
    );
    expect(intent).toContain('EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, MINIMUM_LENGTH_MS');
    expect(kotlin).toContain('COMPLETE_SILENCE_MS = 3000L');
    expect(kotlin).toContain('POSSIBLY_COMPLETE_SILENCE_MS = 2500L');
    expect(kotlin).toContain('MINIMUM_LENGTH_MS = 4000L');
    // Nothing of ours closes the listening early: only the final result is read.
    expect(kotlin).not.toContain('EXTRA_PARTIAL_RESULTS');
  });

  it('a saved sentence is announced by a lasting notification that opens Review, a long toast without permission', () => {
    const kotlin = readFileSync(join(kotlinDir, 'VoiceCaptureActivity.kt'), 'utf8');
    const result = kotlin.slice(
      kotlin.indexOf('override fun onActivityResult'),
      kotlin.indexOf('/** Write one drop'),
    );
    expect(result).toContain('if (!notifyAdded(heard.take(MAX_HEARD)))');
    expect(result).toContain('Toast.LENGTH_LONG');
    expect(result).not.toContain('Toast.LENGTH_SHORT');
    const notify = kotlin.slice(kotlin.indexOf('private fun notifyAdded'));
    expect(notify).toContain('Manifest.permission.POST_NOTIFICATIONS');
    expect(notify).toContain('areNotificationsEnabled()');
    expect(notify).toContain('NotificationManager.IMPORTANCE_DEFAULT');
    expect(notify).toContain('R.string.waves_widget_voice_added');
    expect(notify).toContain('R.string.waves_widget_captures_channel');
    expect(notify).toContain('Notification.BigTextStyle().bigText(heard)');
    expect(notify).toContain('Uri.parse("waves:///captures")');
    expect(notify).toContain('PendingIntent.FLAG_IMMUTABLE');
    expect(notify).not.toContain('setOngoing');
    expect(kotlin).toContain('getIdentifier("notification_icon", "drawable", packageName)');
    expect(STRINGS).toHaveProperty('waves_widget_voice_added', 'Saved for Waves Review');
    expect(STRINGS).toHaveProperty('waves_widget_captures_channel', 'Widget captures');
  });

  it('the drop folder matches the one the app reads', () => {
    const { VOICE_DROP_DIR: plugin } = _internals as { VOICE_DROP_DIR: string };
    const app = readFileSync(join(__dirname, '../src/lib/widgetVoiceInbox.ts'), 'utf8');
    expect(app).toContain(`export const VOICE_DROP_DIR = '${plugin}';`);
    expect(STRINGS).toHaveProperty('waves_widget_voice_saved', 'Saved to Review: %1$s');
  });

  it('the scan tile unlocks first on the lock screen, then opens the scanner', () => {
    const kotlin = readFileSync(join(kotlinDir, 'ScanTileService.kt'), 'utf8');
    expect(kotlin).toContain('unlockAndRun');
    expect(kotlin).toContain('waves:///capture?scan=${System.currentTimeMillis()}&src=widget');
  });

  it('the Speak widgets carry the muted vertical Waves label, and Speak and Add are localised', () => {
    for (const key of ['speakadd', 'voiceonly']) {
      const layout = read(join('res', 'layout', `widget_${key}.xml`));
      expect(layout).toContain('android:rotation="-90"');
      expect(layout).toContain('@string/waves_widget_brand');
    }
    expect(read(join('res', 'values', 'waves_widget_colors.xml'))).toContain('#A9AECF');
    expect(read(join('res', 'layout', 'widget_voiceonly.xml'))).toContain(
      'android:layout_width="44dp"',
    );
    for (const lang of ['hi', 'ta', 'ar']) {
      const xml = read(join('res', `values-${lang}`, 'waves_widget_strings.xml'));
      expect(xml).toContain('name="waves_widget_speak"');
      expect(xml).toContain('name="waves_widget_add"');
    }
  });
});

describe('withWavesWidgets — iOS target', () => {
  const swift = readFileSync(join(__dirname, '..', 'targets', 'widgets', 'index.swift'), 'utf8');
  const strings = JSON.parse(
    readFileSync(join(__dirname, '..', 'targets', 'widgets', 'Localizable.xcstrings'), 'utf8'),
  );

  it('registers the two Speak widgets (and no search widget) and links to the same routes', () => {
    const bundle = swift.slice(swift.indexOf('struct WavesWidgets: WidgetBundle'));
    expect(bundle).toContain('WavesSpeakAddWidget()');
    expect(bundle).toContain('WavesVoiceWidget()');
    expect(swift).not.toContain('WavesSearchWidget');
    expect(swift).not.toContain('category');
    // `src=widget` marks every widget tap so its draft shows "Widget" in Review.
    expect(swift).toContain('static let voice = URL(string: "waves:///voice?src=widget")!');
    expect(swift).toContain('static let manual = URL(string: "waves:///capture?src=widget")!');
    expect(swift).toContain('capture?scan=\\(nonce)&src=widget');
    expect(swift).toContain('.configurationDisplayName("Speak")');
  });

  it('localises Speak and Add in en, hi, ta and ar', () => {
    for (const key of ['Speak', 'Add']) {
      expect(Object.keys(strings.strings[key].localizations).sort()).toEqual([
        'ar',
        'en',
        'hi',
        'ta',
      ]);
    }
  });
});
