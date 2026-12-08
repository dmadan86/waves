/**
 * Home-screen launcher widgets for Android.
 *
 * Two widgets, both on a dark card:
 *
 *   - Speak & Add (2x2, resizable to 2x1): a Speak tile (voice) and an Add tile (quick add).
 *   - Speak (1x2, resizable to 1x1): one mic circle (voice).
 *
 * (An earlier Search widget, 4x2 with a pill and category chips, was removed;
 * it is listed in RETIRED so prebuild cleans it out of an existing android/.)
 *
 * Every tap fires a deep link the app already resolves (`/capture`, routed
 * through `+native-intent.ts`) — except voice, which goes through the
 * transparent `VoiceCaptureActivity` trampoline below: speech is captured over
 * the home screen, saved for Review in the app's private files and confirmed in
 * a toast, without ever opening the app. The widget holds no data and runs no
 * timeline; it is a pure shortcut.
 *
 * Why a config plugin rather than checked-in native files: `android/` is
 * generated and gitignored (CNG / prebuild), so anything dropped there by hand
 * is erased on the next `expo prebuild`. Every widget source — the manifest
 * receivers, the `res/` xml/layout/drawable/values, and the Kotlin providers —
 * is therefore emitted here so prebuild reproduces it.
 *
 * Layouts use only what RemoteViews can inflate (LinearLayout, FrameLayout,
 * ImageView, TextView); icons are vector drawables and every rounded surface is
 * a shape drawable. Colours live in values / values-night, so the widgets
 * follow the system theme with no code.
 *
 * The iOS half of this feature lives in `targets/widgets` (@bacons/apple-targets).
 */

const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod, AndroidConfig } = require('expo/config-plugins');

/** `scheme` matches the primary app scheme in app.json. */
const SCHEME = 'waves';

/**
 * The deep links each tap fires. `src=widget` marks the tap as a widget's, so
 * the draft it makes shows "Widget" in Review (the app accepts that exact value
 * only; a link without it is simply untagged).
 */
const WIDGET_SRC = 'src=widget';
const LINKS = {
  manual: `${SCHEME}:///capture?${WIDGET_SRC}`,
};

/** Marks a tap that launches the voice trampoline instead of a deep link. */
const VOICE = 'voice';

/** Brand purple — `color.brand` in packages/ui/src/themes.ts (light). */
const BRAND = '#0A66C2';

/**
 * Every string the widgets draw, as Android string resources, in English. The
 * app's own translations live in JS (src/i18n), which a launcher cannot read;
 * the few labels that are translated are in TRANSLATIONS below.
 */
const STRINGS = {
  waves_tile_scan: 'Scan a bill',
  waves_widget_brand: 'Waves',
  waves_widget_voiceonly_description: 'Speak an expense in one tap',
  waves_widget_speak: 'Speak',
  waves_widget_add: 'Add',
  waves_widget_speakadd_label: 'Waves — Speak & Add',
  waves_widget_speakadd_description: 'Speak or add an expense in one tap',
  // The toast the voice widget leaves on the home screen once a sentence is saved.
  waves_widget_voice_saved: 'Saved to Review: %1$s',
  waves_widget_voice_added: 'Saved for Waves Review',
  waves_widget_captures_channel: 'Widget captures',
};

/**
 * Translations of the Speak & Add labels (the only widget strings that are
 * localised). Short on purpose: they sit under a 22dp icon in half of a 2x1.
 * Everything else falls back to English.
 */
const TRANSLATIONS = {
  hi: { waves_widget_speak: 'बोलें', waves_widget_add: 'जोड़ें' },
  ta: { waves_widget_speak: 'பேசு', waves_widget_add: 'சேர்' },
  ar: { waves_widget_speak: 'تحدّث', waves_widget_add: 'إضافة' },
};

// An Android string resource: XML-escape, then the resource format's own
// escapes. The backslash goes first so the ones added for quotes survive.
const escapeXml = (s) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"');

const stringsXml = (strings) => `<?xml version="1.0" encoding="utf-8"?>
<resources>
${Object.entries(strings)
  .map(([name, value]) => `  <string name="${name}">${escapeXml(value)}</string>`)
  .join('\n')}
</resources>
`;
const STRINGS_XML = stringsXml(STRINGS);

// --- colours ------------------------------------------------------------------

/**
 * Light and dark values, from the app theme (packages/ui): the brand for the
 * logo and the Speak tile, white on it. The Speak widgets sit on the same dark
 * card in both themes.
 */
const COLORS = {
  waves_widget_logo: [BRAND, BRAND],
  waves_widget_on_brand: ['#FFFFFF', '#FFFFFF'],
  // Speak & Add: a dark card in both themes, with a slightly lighter tile for Add.
  waves_widget_dark_card: ['#16162A', '#16162A'],
  waves_widget_dark_tile: ['#2A2A47', '#2A2A47'],
  waves_widget_brand_muted: ['#A9AECF', '#A9AECF'],
};

const colorsXml = (index) => `<?xml version="1.0" encoding="utf-8"?>
<resources>
${Object.entries(COLORS)
  .map(([name, pair]) => `  <color name="${name}">${pair[index]}</color>`)
  .join('\n')}
</resources>
`;
const COLORS_LIGHT = colorsXml(0);
const COLORS_DARK = colorsXml(1);

// --- drawables ----------------------------------------------------------------

const roundedRect = (color, radius, stroke) => `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="${color}" />
  <corners android:radius="${radius}dp" />${
    stroke ? `\n  <stroke android:width="1dp" android:color="${stroke}" />` : ''
  }
</shape>
`;

/** A 24dp Material-style glyph. The ImageView tints it, so one shape serves every colour. */
const vec = (pathData) => `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
  <path android:fillColor="#FFFFFFFF" android:pathData="${pathData}" />
</vector>
`;

/** The purple "W" logo tile: a brand rounded square with a white stroked W. */
const LOGO = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="40dp" android:height="40dp" android:viewportWidth="40" android:viewportHeight="40">
  <path android:fillColor="@color/waves_widget_logo"
    android:pathData="M11,0h18a11,11 0,0 1,11 11v18a11,11 0,0 1,-11 11h-18a11,11 0,0 1,-11 -11v-18a11,11 0,0 1,11 -11z" />
  <path android:strokeColor="@color/waves_widget_on_brand" android:strokeWidth="3.4"
    android:strokeLineCap="round" android:strokeLineJoin="round"
    android:pathData="M10.5,13L15.25,27L20,16.5L24.75,27L29.5,13" />
</vector>
`;

const DRAWABLES = {
  widget_circle_brand: `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="oval">
  <solid android:color="@color/waves_widget_logo" />
</shape>
`,
  widget_dark_card: roundedRect('@color/waves_widget_dark_card', 24),
  widget_tile_brand: roundedRect('@color/waves_widget_logo', 16),
  widget_tile_dark: roundedRect('@color/waves_widget_dark_tile', 16),
  ic_widget_logo: LOGO,
  ic_widget_mic: vec(
    'M12,3a3,3 0,0 1,3 3v6a3,3 0,0 1,-6 0V6a3,3 0,0 1,3 -3zM5,11h2a5,5 0,0 0,10 0h2a7,7 0,0 1,-6 6.92V21h-2v-3.08A7,7 0,0 1,5 11z',
  ),
  // The same viewfinder glyph as the app-icon Scan shortcut (withShortcutIcons.js).
  ic_tile_scan: vec(
    'M4,4h4v2H6v2H4zM16,4h4v4h-2V6h-2zM4,16h2v2h2v2H4zM18,16h2v4h-4v-2h2zM7,11h10v2H7z',
  ),
  // The same plus as the app-icon Add shortcut (withShortcutIcons.js).
  ic_widget_tile_plus: vec('M11,5h2v6h6v2h-6v6h-2v-6H5v-2h6z'),
};

// --- the widgets --------------------------------------------------------

/**
 * Speak & Add (2x2 by default, resizable to 2x1): two equal tiles. Speak launches the voice trampoline, so every tap captures fresh speech even when the
 * voice screen is already open; Add opens quick add.
 */
const SPEAK_ADD = {
  className: 'WavesSpeakAddWidget',
  key: 'speakadd',
  label: '@string/waves_widget_speakadd_label',
  description: '@string/waves_widget_speakadd_description',
  info: {
    minWidth: 110,
    // Two rows tall by default: one row made the tiles hard to hit. Still resizable down to one row.
    minHeight: 110,
    minResizeWidth: 110,
    minResizeHeight: 40,
    cellsW: 2,
    cellsH: 2,
    resize: 'horizontal|vertical',
  },
  taps: [
    { id: 'widget_root', target: LINKS.manual, requestCode: 40 },
    { id: 'widget_speak', target: VOICE, requestCode: 41 },
    { id: 'widget_add', target: LINKS.manual, requestCode: 42 },
  ],
};

/** Just voice (1x2 by default, resizable to 1x1): one blue circle with a mic that launches the voice trampoline, and a small vertical brand label. */
const VOICE_ONLY = {
  className: 'WavesVoiceWidget',
  key: 'voiceonly',
  // The gallery name is the translated "Speak".
  label: '@string/waves_widget_speak',
  description: '@string/waves_widget_voiceonly_description',
  info: {
    minWidth: 40,
    minHeight: 110,
    minResizeWidth: 40,
    minResizeHeight: 40,
    cellsW: 1,
    cellsH: 2,
    resize: 'vertical',
  },
  taps: [
    { id: 'widget_root', target: VOICE, requestCode: 43 },
    { id: 'widget_voice', target: VOICE, requestCode: 44 },
  ],
};

const WIDGETS = [SPEAK_ADD, VOICE_ONLY];

/** Every tap target a widget wires, root first. */
function tapsOf(widget) {
  return widget.taps;
}

/**
 * The widgets earlier versions shipped and this one does not: three 1x1
 * launchers, the compact (4x1) and action-grid (4x2) widgets, then the
 * Search (4x2) widget. A
 * non-clean prebuild merges into the existing android/, so their
 * receivers and sources would linger and point at resources that are gone;
 * they are removed explicitly.
 */
const RETIRED = [
  { className: 'QuickExpenseWidget', key: 'quick' },
  { className: 'ScanReceiptWidget', key: 'scan' },
  { className: 'VoiceWidget', key: 'voice' },
  { className: 'WavesCompactWidget', key: 'compact' },
  { className: 'WavesHomeWidget', key: 'home' },
  { className: 'WavesSearchWidget', key: 'search' },
];
const RETIRED_DRAWABLES = [
  'widget_background',
  'widget_home_container',
  'widget_home_pill',
  'widget_home_tile',
  'ic_widget_add',
  'ic_widget_scan',
  'ic_widget_voice',
  'ic_widget_mark',
  'ic_widget_waveform',
  'ic_widget_photo',
  'widget_tile_lilac',
  'widget_tile_sky',
  'widget_tile_peach',
  'widget_tile_mint',
  'widget_circle_lilac',
  'widget_circle_sky',
  'widget_circle_brand_soft',
  'widget_circle_chip',
  'ic_widget_camera',
  'ic_widget_plus',
  'ic_widget_receipt',
  'ic_widget_settings',
  // The Search widget's.
  'widget_card',
  'widget_pill',
  'widget_chip',
  'ic_widget_food',
  'ic_widget_travel',
  'ic_widget_shopping',
  'ic_widget_more',
];

// --- provider info --------------------------------------------------------------

const infoXml = (widget) => {
  const i = widget.info;
  return `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
  android:minWidth="${i.minWidth}dp"
  android:minHeight="${i.minHeight}dp"
  android:minResizeWidth="${i.minResizeWidth}dp"
  android:minResizeHeight="${i.minResizeHeight}dp"
  android:targetCellWidth="${i.cellsW}"
  android:targetCellHeight="${i.cellsH}"
  android:resizeMode="${i.resize}"
  android:widgetCategory="home_screen"
  android:updatePeriodMillis="0"
  android:description="${widget.description}"
  android:previewImage="@drawable/ic_widget_logo"
  android:previewLayout="@layout/widget_${widget.key}"
  android:initialLayout="@layout/widget_${widget.key}" />
`;
};

// --- layouts -----------------------------------------------------------------

const speakAddLayoutXml = () => {
  const tile = (id, background, icon, label) => `  <LinearLayout
    android:id="@+id/${id}"
    android:layout_width="0dp"
    android:layout_height="match_parent"
    android:layout_weight="1"
    android:layout_margin="3dp"
    android:orientation="vertical"
    android:gravity="center"
    android:background="@drawable/${background}"
    android:contentDescription="@string/${label}">
    <ImageView
      android:layout_width="30dp"
      android:layout_height="30dp"
      android:src="@drawable/${icon}"
      android:tint="@color/waves_widget_on_brand"
      android:importantForAccessibility="no" />
    <TextView
      android:layout_width="wrap_content"
      android:layout_height="wrap_content"
      android:layout_marginTop="4dp"
      android:text="@string/${label}"
      android:textColor="@color/waves_widget_on_brand"
      android:textSize="15sp"
      android:textStyle="bold"
      android:maxLines="1"
      android:ellipsize="end" />
  </LinearLayout>`;
  return `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:id="@+id/widget_root"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:orientation="horizontal"
  android:padding="3dp"
  android:background="@drawable/widget_dark_card">
${tile('widget_speak', 'widget_tile_brand', 'ic_widget_mic', 'waves_widget_speak')}
${tile('widget_add', 'widget_tile_dark', 'ic_widget_tile_plus', 'waves_widget_add')}
  <LinearLayout
    android:layout_width="14dp"
    android:layout_height="match_parent"
    android:layout_marginEnd="2dp"
    android:orientation="vertical"
    android:gravity="center_horizontal">
    <FrameLayout
      android:layout_width="match_parent"
      android:layout_height="0dp"
      android:layout_weight="1">
      <TextView
        android:layout_width="40dp"
        android:layout_height="wrap_content"
        android:layout_gravity="center"
        android:rotation="-90"
        android:gravity="center"
        android:text="@string/waves_widget_brand"
        android:textColor="@color/waves_widget_brand_muted"
        android:textSize="11sp"
        android:maxLines="1"
        android:importantForAccessibility="no" />
    </FrameLayout>
  </LinearLayout>
</LinearLayout>
`;
};

const voiceOnlyLayoutXml = () => `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:id="@+id/widget_root"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:orientation="horizontal"
  android:gravity="center"
  android:paddingStart="4dp"
  android:paddingEnd="2dp"
  android:background="@drawable/widget_dark_card">
  <FrameLayout
    android:id="@+id/widget_voice"
    android:layout_width="56dp"
    android:layout_height="56dp"
    android:background="@drawable/widget_circle_brand"
    android:contentDescription="@string/waves_widget_speak">
    <ImageView
      android:layout_width="28dp"
      android:layout_height="28dp"
      android:layout_gravity="center"
      android:src="@drawable/ic_widget_mic"
      android:tint="@color/waves_widget_on_brand"
      android:importantForAccessibility="no" />
  </FrameLayout>
  <LinearLayout
    android:layout_width="12dp"
    android:layout_height="match_parent"
    android:layout_marginEnd="0dp"
    android:orientation="vertical"
    android:gravity="center_horizontal">
    <FrameLayout
      android:layout_width="match_parent"
      android:layout_height="0dp"
      android:layout_weight="1">
      <TextView
        android:layout_width="40dp"
        android:layout_height="wrap_content"
        android:layout_gravity="center"
        android:rotation="-90"
        android:gravity="center"
        android:text="@string/waves_widget_brand"
        android:textColor="@color/waves_widget_brand_muted"
        android:textSize="9sp"
        android:maxLines="1"
        android:importantForAccessibility="no" />
    </FrameLayout>
  </LinearLayout>
</LinearLayout>
`;

const LAYOUTS = {
  speakadd: speakAddLayoutXml,
  voiceonly: voiceOnlyLayoutXml,
};

// --- Kotlin providers ----------------------------------------------------------

const kotlinProvider = (widget, pkg) => {
  const bindings = tapsOf(widget)
    .map(
      (tap) => `    views.setOnClickPendingIntent(
      R.id.${tap.id},
      PendingIntent.getActivity(context, ${tap.requestCode}, ${
        tap.target === VOICE ? 'voice(context)' : `deepLink(context, "${tap.target}")`
      }, FLAGS),
    )`,
    )
    .join('\n');
  return `package ${pkg}.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import ${pkg}.R

/**
 * The "${widget.key}" home-screen widget. Every tap fires a deep link the app
 * already routes, except voice, which launches VoiceCaptureActivity.
 * Generated by plugins/withWavesWidgets.js; do not edit under android/.
 */
class ${widget.className} : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    for (id in ids) {
      val views = RemoteViews(context.packageName, R.layout.widget_${widget.key})
      bind(context, views)
      manager.updateAppWidget(id, views)
    }
  }

  private fun bind(context: Context, views: RemoteViews) {
${bindings}
  }

  private fun deepLink(context: Context, url: String) =
    Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
      setPackage(context.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }

  private fun voice(context: Context) =
    Intent(context, VoiceCaptureActivity::class.java).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }

  companion object {
    // Immutable pending intents are mandatory from Android 12.
    private const val FLAGS = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
  }
}
`;
};

/**
 * Where the voice trampoline leaves what it heard, under the app's private files
 * dir (`Context.filesDir`, which expo-file-system calls `Paths.document`). Only
 * this app's own process can write there, so a file in it is a trusted hand-off —
 * unlike the `waves://voice?heard=` link, which any app or web page can fire.
 * `src/lib/widgetVoiceInbox.ts` reads the same name; keep the two in step.
 */
const VOICE_DROP_DIR = 'widget-voice';

/**
 * The transparent trampoline every voice tap launches: it fires the platform
 * speech recogniser (offline-preferred, so the on-device model is used where the
 * network one is unreliable) over the home screen, then drops the transcript into
 * the app's private `${VOICE_DROP_DIR}/` folder, says so in a notification that
 * stays until dismissed (a long toast when notifications are off) and finishes —
 * the reader never leaves the home screen: no splash, no app UI, no app-lock
 * prompt. The app files each drop as a Review draft the next time it is open and
 * unlocked (`WidgetVoiceInboxHandler`). A cancel just closes; only a phone with no
 * speech service at all falls back to opening the in-app mic.
 */
const trampolineActivity = (pkg) => `package ${pkg}.widget

import android.Manifest
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.speech.RecognizerIntent
import android.widget.Toast
import java.io.File
import java.util.UUID
import org.json.JSONObject
import ${pkg}.R

/**
 * Instant voice capture for the ${SCHEME} widgets' mic buttons.
 * Generated by plugins/withWavesWidgets.js; do not edit under android/.
 */
class VoiceCaptureActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val recognize = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
      putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
      // Wait through a pause: a sentence with two amounts has a breath in it.
      // Google's dialog treats these as hints and may still close sooner.
      putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, COMPLETE_SILENCE_MS)
      putExtra(
        RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS,
        POSSIBLY_COMPLETE_SILENCE_MS,
      )
      putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, MINIMUM_LENGTH_MS)
    }
    try {
      startActivityForResult(recognize, REQUEST_SPEECH)
    } catch (e: Exception) {
      // No speech service on this device — open the in-app mic instead.
      openApp()
    }
  }

  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    val heard =
      if (requestCode == REQUEST_SPEECH && resultCode == RESULT_OK) {
        data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.trim()
      } else {
        null
      }
    // A cancel, or nothing heard: the reader backed out, so just close.
    if (!heard.isNullOrEmpty()) {
      if (drop(heard.take(MAX_HEARD))) {
        if (!notifyAdded(heard.take(MAX_HEARD))) {
          // Notifications are off (or not allowed yet): a long toast instead.
          Toast.makeText(
            applicationContext,
            getString(R.string.waves_widget_voice_saved, heard.take(TOAST_HEARD)),
            Toast.LENGTH_LONG,
          ).show()
        }
      } else {
        // The private folder could not be written: hand over the old way.
        openApp(heard)
        return
      }
    }
    finish()
  }

  /** Write one drop atomically (temp file, then rename), so the app never reads half of it. */
  private fun drop(heard: String): Boolean =
    try {
      val dir = File(filesDir, "${VOICE_DROP_DIR}").apply { mkdirs() }
      val id = UUID.randomUUID().toString()
      val body =
        JSONObject()
          .put("v", 1)
          .put("id", id)
          .put("heard", heard)
          .put("at", System.currentTimeMillis())
          .toString()
      val tmp = File(dir, "\$id.tmp")
      tmp.writeText(body, Charsets.UTF_8)
      tmp.renameTo(File(dir, "\$id.json"))
    } catch (e: Exception) {
      false
    }

  /**
   * "Saved for Waves Review" with what was heard (its amounts included; hidden on
   * the lock screen), staying until dismissed; a tap opens Review. False when it cannot be shown, so the
   * caller falls back to a toast.
   */
  private fun notifyAdded(heard: String): Boolean =
    try {
      val manager = getSystemService(NotificationManager::class.java)
      val allowed =
        Build.VERSION.SDK_INT < 33 ||
          checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
      if (manager == null || !allowed || !manager.areNotificationsEnabled()) {
        false
      } else {
        if (Build.VERSION.SDK_INT >= 26) {
          // Idempotent: creating a channel that exists only refreshes its name.
          manager.createNotificationChannel(
            NotificationChannel(
              CAPTURES_CHANNEL,
              getString(R.string.waves_widget_captures_channel),
              NotificationManager.IMPORTANCE_DEFAULT,
            ),
          )
        }
        val open =
          Intent(Intent.ACTION_VIEW, Uri.parse("${SCHEME}:///captures")).apply {
            setPackage(packageName)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
          }
        val tap =
          PendingIntent.getActivity(
            this,
            REQUEST_REVIEW,
            open,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
          )
        val builder =
          if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CAPTURES_CHANNEL)
          else Notification.Builder(this)
        val publicBuilder =
          if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CAPTURES_CHANNEL)
          else Notification.Builder(this)
        val notification =
          builder
            .setSmallIcon(smallIcon())
            .setContentTitle(getString(R.string.waves_widget_voice_added))
            .setContentText(heard)
            .setStyle(Notification.BigTextStyle().bigText(heard))
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setPublicVersion(
              publicBuilder
                .setSmallIcon(smallIcon())
                .setContentTitle(getString(R.string.waves_widget_voice_added))
                .build(),
            )
            .setContentIntent(tap)
            .setAutoCancel(true)
            .build()
        manager.notify(System.currentTimeMillis().toInt(), notification)
        true
      }
    } catch (e: Exception) {
      false
    }

  /** The app's notification icon (expo-notifications), else the widget's mic glyph. */
  private fun smallIcon(): Int {
    val icon = resources.getIdentifier("notification_icon", "drawable", packageName)
    return if (icon != 0) icon else R.drawable.ic_widget_mic
  }

  private fun openApp(heard: String? = null) {
    val builder = Uri.parse("${SCHEME}:///voice?${WIDGET_SRC}").buildUpon()
    if (heard != null) {
      builder.appendQueryParameter("heard", heard)
      builder.appendQueryParameter("hn", System.currentTimeMillis().toString())
    }
    val intent =
      Intent(Intent.ACTION_VIEW, builder.build()).apply {
        setPackage(packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      }
    startActivity(intent)
    finish()
  }

  companion object {
    private const val REQUEST_SPEECH = 4201
    private const val REQUEST_REVIEW = 4202
    private const val CAPTURES_CHANNEL = "waves_widget_captures"
    private const val COMPLETE_SILENCE_MS = 3000L
    private const val POSSIBLY_COMPLETE_SILENCE_MS = 2500L
    private const val MINIMUM_LENGTH_MS = 4000L
    private const val MAX_HEARD = 500
    private const val TOAST_HEARD = 60
  }
}
`;

/**
 * The Quick Settings "Scan a bill" tile: one press from the pulled-down shade —
 * on the lock screen too, where Android asks to unlock first — opens the
 * receipt scanner, the same `/capture?scan=<nonce>` the app-icon Scan shortcut
 * routes to.
 */
const scanTileService = (pkg) => `package ${pkg}.widget

import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.service.quicksettings.TileService

/** Generated by plugins/withWavesWidgets.js; do not edit under android/. */
class ScanTileService : TileService() {
  override fun onClick() {
    super.onClick()
    if (isLocked) unlockAndRun { open() } else open()
  }

  private fun open() {
    val intent =
      Intent(Intent.ACTION_VIEW, Uri.parse("${SCHEME}:///capture?scan=\${System.currentTimeMillis()}&${WIDGET_SRC}")).apply {
        setPackage(packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      }
    if (Build.VERSION.SDK_INT >= 34) {
      startActivityAndCollapse(
        PendingIntent.getActivity(
          this, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        ),
      )
    } else {
      @Suppress("DEPRECATION")
      startActivityAndCollapse(intent)
    }
  }
}
`;

// --- manifest -----------------------------------------------------------------

function addReceivers(androidManifest) {
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);
  application.receiver = (application.receiver ?? []).filter(
    (r) => !RETIRED.some((w) => r?.$?.['android:name'] === `.widget.${w.className}`),
  );

  for (const widget of WIDGETS) {
    const name = `.widget.${widget.className}`;
    const receiver = {
      $: { 'android:name': name, 'android:exported': 'true', 'android:label': widget.label },
      'intent-filter': [
        {
          action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }],
        },
      ],
      'meta-data': [
        {
          $: {
            'android:name': 'android.appwidget.provider',
            'android:resource': `@xml/widget_${widget.key}_info`,
          },
        },
      ],
    };
    // Idempotent: prebuild may run this more than once, and an existing entry
    // is replaced so its label is current.
    const at = application.receiver.findIndex((r) => r?.$?.['android:name'] === name);
    if (at >= 0) application.receiver[at] = receiver;
    else application.receiver.push(receiver);
  }
  return androidManifest;
}

/**
 * Register the transparent voice-capture trampoline as an internal Activity: not
 * exported (only the app's own widgets launch it), kept off the recents list,
 * and on its own empty task affinity so it never merges into the app's task.
 */
function addVoiceActivity(androidManifest) {
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);
  application.activity = application.activity ?? [];
  const name = '.widget.VoiceCaptureActivity';
  if (application.activity.some((a) => a?.$?.['android:name'] === name)) return androidManifest;
  application.activity.push({
    $: {
      'android:name': name,
      'android:theme': '@android:style/Theme.Translucent.NoTitleBar',
      'android:exported': 'false',
      'android:excludeFromRecents': 'true',
      'android:taskAffinity': '',
      'android:configChanges': 'orientation|screenSize|keyboardHidden',
    },
  });
  return androidManifest;
}

/** Register the scan tile; the BIND permission means only the system can bind it. */
function addScanTile(androidManifest) {
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);
  application.service = application.service ?? [];
  const name = '.widget.ScanTileService';
  if (application.service.some((s) => s?.$?.['android:name'] === name)) return androidManifest;
  application.service.push({
    $: {
      'android:name': name,
      'android:exported': 'true',
      'android:label': '@string/waves_tile_scan',
      'android:icon': '@drawable/ic_tile_scan',
      'android:permission': 'android.permission.BIND_QUICK_SETTINGS_TILE',
    },
    'intent-filter': [
      { action: [{ $: { 'android:name': 'android.service.quicksettings.action.QS_TILE' } }] },
    ],
  });
  return androidManifest;
}

// --- file writing -------------------------------------------------------------

function writeFile(filePath, contents) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents);
}

function writeNativeSources(projectRoot, pkg) {
  const main = path.join(projectRoot, 'android', 'app', 'src', 'main');
  const res = path.join(main, 'res');
  const kotlinDir = path.join(main, 'java', ...pkg.split('.'), 'widget');

  // What older versions wrote and this one no longer does.
  for (const w of RETIRED) {
    fs.rmSync(path.join(res, 'xml', `widget_${w.key}_info.xml`), { force: true });
    fs.rmSync(path.join(res, 'layout', `widget_${w.key}.xml`), { force: true });
    fs.rmSync(path.join(kotlinDir, `${w.className}.kt`), { force: true });
  }
  for (const name of RETIRED_DRAWABLES) {
    fs.rmSync(path.join(res, 'drawable', `${name}.xml`), { force: true });
  }

  for (const [name, body] of Object.entries(DRAWABLES)) {
    writeFile(path.join(res, 'drawable', `${name}.xml`), body);
  }
  writeFile(path.join(res, 'values', 'waves_widget_colors.xml'), COLORS_LIGHT);
  writeFile(path.join(res, 'values-night', 'waves_widget_colors.xml'), COLORS_DARK);
  writeFile(path.join(res, 'values', 'waves_widget_strings.xml'), STRINGS_XML);
  for (const [lang, strings] of Object.entries(TRANSLATIONS)) {
    writeFile(path.join(res, `values-${lang}`, 'waves_widget_strings.xml'), stringsXml(strings));
  }

  for (const widget of WIDGETS) {
    writeFile(path.join(res, 'xml', `widget_${widget.key}_info.xml`), infoXml(widget));
    writeFile(path.join(res, 'layout', `widget_${widget.key}.xml`), LAYOUTS[widget.key]());
    writeFile(path.join(kotlinDir, `${widget.className}.kt`), kotlinProvider(widget, pkg));
  }
  writeFile(path.join(kotlinDir, 'VoiceCaptureActivity.kt'), trampolineActivity(pkg));
  writeFile(path.join(kotlinDir, 'ScanTileService.kt'), scanTileService(pkg));
}

// --- plugin -------------------------------------------------------------------

module.exports = function withWavesWidgets(config) {
  config = withAndroidManifest(config, (cfg) => {
    cfg.modResults = addReceivers(cfg.modResults);
    cfg.modResults = addVoiceActivity(cfg.modResults);
    cfg.modResults = addScanTile(cfg.modResults);
    return cfg;
  });

  config = withDangerousMod(config, [
    'android',
    (cfg) => {
      const pkg = cfg.android?.package;
      if (!pkg) throw new Error('withWavesWidgets: android.package is not set');
      writeNativeSources(cfg.modRequest.projectRoot, pkg);
      return cfg;
    },
  ]);

  return config;
};

// Exposed for the plugin's unit test (test/widgetsPlugin.test.ts). Not part of
// the plugin's runtime contract.
module.exports._internals = {
  WIDGETS,
  SPEAK_ADD,
  VOICE_ONLY,
  TRANSLATIONS,
  LINKS,
  VOICE,
  RETIRED,
  STRINGS,
  DRAWABLES,
  COLORS_LIGHT,
  COLORS_DARK,
  tapsOf,
  infoXml,
  kotlinProvider,
  trampolineActivity,
  VOICE_DROP_DIR,
  addReceivers,
  addVoiceActivity,
  addScanTile,
  scanTileService,
  writeNativeSources,
};
