package io.github.srushtisridatta.bevy;

import android.app.Activity;
import android.content.Intent;
import android.app.PendingIntent;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationClient;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;
import java.util.Collections;

/** Asks Google for a short-lived pass to BEVY's own hidden folder in the person's Google Drive, and nothing else. */
@CapacitorPlugin(name = "GoogleDrive")
public class GoogleDrivePlugin extends Plugin {

    private static final String FOLDER_ONLY = "https://www.googleapis.com/auth/drive.appdata";
    private ActivityResultLauncher<IntentSenderRequest> window;
    private PluginCall waiting;

    @Override
    public void load() {
        window = getActivity().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), this::answered);
    }

    private AuthorizationClient client() {
        return Identity.getAuthorizationClient(getActivity());
    }

    /** token({ask, stale}) gives {token}, or {} when the person has to agree first and `ask` is off. */
    @PluginMethod
    public void token(PluginCall call) {
        String stale = call.getString("stale");
        if (stale == null) {
            authorize(call);
            return;
        }
        client().clearToken(ClearTokenRequest.builder().setToken(stale).build()).addOnCompleteListener(t -> authorize(call));
    }

    private void authorize(PluginCall call) {
        AuthorizationRequest request = AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(new Scope(FOLDER_ONLY))).build();
        client().authorize(request).addOnSuccessListener(r -> {
            if (!r.hasResolution()) {
                give(call, r);
                return;
            }
            PendingIntent agree = r.getPendingIntent();
            if (!Boolean.TRUE.equals(call.getBoolean("ask", false)) || agree == null) {
                call.resolve(new JSObject());
                return;
            }
            if (waiting != null) waiting.resolve(new JSObject());
            waiting = call;
            window.launch(new IntentSenderRequest.Builder(agree.getIntentSender()).build());
        }).addOnFailureListener(e -> fail(call, e));
    }

    private void answered(ActivityResult result) {
        PluginCall call = waiting;
        waiting = null;
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null) {
            call.resolve(new JSObject());
            return;
        }
        try {
            give(call, client().getAuthorizationResultFromIntent(data));
        } catch (ApiException e) {
            fail(call, e);
        }
    }

    private void give(PluginCall call, AuthorizationResult r) {
        JSObject out = new JSObject();
        if (r.getAccessToken() != null && r.getGrantedScopes().contains(FOLDER_ONLY)) out.put("token", r.getAccessToken());
        call.resolve(out);
    }

    private void fail(PluginCall call, Exception e) {
        int code = e instanceof ApiException ? ((ApiException) e).getStatusCode() : 0;
        if (code == CommonStatusCodes.CANCELED) call.resolve(new JSObject());
        else call.reject("Google login did not work on this phone (code " + code + "). Check that Google Play services is up to date.", e);
    }
}
