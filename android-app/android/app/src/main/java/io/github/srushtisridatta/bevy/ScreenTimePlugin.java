package io.github.srushtisridatta.bevy;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Process;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Reads how long apps were on screen. Nothing leaves the phone: the result only goes to BEVY's own page. */
@CapacitorPlugin(name = "ScreenTime")
public class ScreenTimePlugin extends Plugin {

    private static final int DAYS = 7;

    @SuppressWarnings("deprecation") // the replacement needs Android 10, BEVY runs from Android 8
    private boolean allowed() {
        Context c = getContext();
        AppOpsManager ops = (AppOpsManager) c.getSystemService(Context.APP_OPS_SERVICE);
        return ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.getPackageName()) == AppOpsManager.MODE_ALLOWED;
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent all = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
        try {
            getActivity().startActivity(new Intent(all).setData(Uri.parse("package:" + getContext().getPackageName())));
        } catch (Exception e) { // some phones only offer the full list
            try {
                getActivity().startActivity(all);
            } catch (Exception e2) {
                call.reject("This phone has no usage access screen");
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void read(PluginCall call) {
        JSObject out = new JSObject();
        out.put("allowed", allowed());
        if (allowed()) {
            try {
                fill(out);
            } catch (Exception e) {
                call.reject("Could not read screen time", e);
                return;
            }
        }
        call.resolve(out);
    }

    private void fill(JSObject out) {
        Context c = getContext();
        long now = System.currentTimeMillis();
        Calendar day = Calendar.getInstance();
        day.set(Calendar.HOUR_OF_DAY, 0);
        day.set(Calendar.MINUTE, 0);
        day.set(Calendar.SECOND, 0);
        day.set(Calendar.MILLISECOND, 0);
        day.add(Calendar.DAY_OF_YEAR, 1 - DAYS);
        long[] starts = new long[DAYS + 1];
        String[] names = new String[DAYS];
        SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        for (int i = 0; i < DAYS; i++) {
            starts[i] = day.getTimeInMillis();
            names[i] = iso.format(day.getTime());
            day.add(Calendar.DAY_OF_YEAR, 1);
        }
        starts[DAYS] = day.getTimeInMillis();

        // The home screen is not something anybody spends time "on"
        ResolveInfo home = c.getPackageManager().resolveActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DEFAULT_ONLY);
        String launcher = home == null ? "" : home.activityInfo.packageName;

        long[] totals = new long[DAYS];
        Map<String, Long> today = new HashMap<>();
        UsageEvents events = ((UsageStatsManager) c.getSystemService(Context.USAGE_STATS_SERVICE)).queryEvents(starts[0], now);
        UsageEvents.Event e = new UsageEvents.Event();
        String app = null, screen = null;
        long since = 0;
        while (events != null && events.hasNextEvent()) {
            events.getNextEvent(e);
            int type = e.getEventType();
            boolean opened = type == UsageEvents.Event.ACTIVITY_RESUMED;
            boolean left = (type == UsageEvents.Event.ACTIVITY_PAUSED || type == UsageEvents.Event.ACTIVITY_STOPPED)
                && app != null && app.equals(e.getPackageName()) && String.valueOf(e.getClassName()).equals(screen);
            boolean dark = type == UsageEvents.Event.SCREEN_NON_INTERACTIVE || type == UsageEvents.Event.DEVICE_SHUTDOWN;
            if (!opened && !left && !dark) continue;
            // Only one app is counted at a time, so split screen does not double the total
            if (app != null && !app.equals(launcher)) add(app, since, e.getTimeStamp(), starts, totals, today);
            app = opened ? e.getPackageName() : null;
            screen = opened ? String.valueOf(e.getClassName()) : null;
            since = e.getTimeStamp();
        }
        if (app != null && !app.equals(launcher)) add(app, since, now, starts, totals, today);

        JSArray days = new JSArray();
        for (int i = 0; i < DAYS; i++) {
            if (totals[i] == 0 && i < DAYS - 1) continue; // the phone has forgotten that day
            JSObject d = new JSObject();
            d.put("date", names[i]);
            d.put("minutes", Math.round(totals[i] / 60000.0));
            days.put(d);
        }
        out.put("days", days);

        List<Map.Entry<String, Long>> top = new ArrayList<>(today.entrySet());
        top.sort((a, b) -> Long.compare(b.getValue(), a.getValue()));
        JSArray apps = new JSArray();
        for (Map.Entry<String, Long> t : top) {
            long minutes = Math.round(t.getValue() / 60000.0);
            if (minutes < 1 || apps.length() == 5) break;
            JSObject a = new JSObject();
            a.put("name", label(t.getKey()));
            a.put("minutes", minutes);
            apps.put(a);
        }
        out.put("apps", apps);
    }

    /** Adds one stretch of use, split where it crosses midnight. */
    private static void add(String app, long from, long to, long[] starts, long[] totals, Map<String, Long> today) {
        for (int i = 0; i < totals.length; i++) {
            long ms = Math.min(to, starts[i + 1]) - Math.max(from, starts[i]);
            if (ms <= 0) continue;
            totals[i] += ms;
            if (i == totals.length - 1) today.merge(app, ms, Long::sum);
        }
    }

    private String label(String app) {
        PackageManager pm = getContext().getPackageManager();
        try {
            return pm.getApplicationLabel(pm.getApplicationInfo(app, 0)).toString();
        } catch (PackageManager.NameNotFoundException e) {
            return app.substring(app.lastIndexOf('.') + 1);
        }
    }
}
