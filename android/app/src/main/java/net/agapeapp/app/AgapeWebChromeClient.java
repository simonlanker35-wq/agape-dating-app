package net.agapeapp.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.webkit.GeolocationPermissions;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebChromeClient;

// Capacitor always asks for the approximate and the precise location together, and on Android 11 and
// older it counts a missing precise location as "no". Agape only declares the approximate one, so the
// location question is answered here. Everything else stays as Capacitor does it.
public class AgapeWebChromeClient extends BridgeWebChromeClient {

    private final Bridge bridge;
    private final ActivityResultLauncher<String> locationLauncher;
    private String pendingOrigin;
    private GeolocationPermissions.Callback pendingCallback;

    // Must be created while the activity is being created: Android only accepts new launchers until it starts
    public AgapeWebChromeClient(Bridge bridge) {
        super(bridge);
        this.bridge = bridge;
        locationLauncher = bridge.registerForActivityResult(new ActivityResultContracts.RequestPermission(), this::answer);
    }

    @Override
    public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
        if (
            ContextCompat.checkSelfPermission(bridge.getContext(), Manifest.permission.ACCESS_COARSE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        ) {
            callback.invoke(origin, true, false);
            return;
        }
        answer(false); // an older question that is still open
        pendingOrigin = origin;
        pendingCallback = callback;
        locationLauncher.launch(Manifest.permission.ACCESS_COARSE_LOCATION);
    }

    private void answer(boolean granted) {
        if (pendingCallback == null) return;
        pendingCallback.invoke(pendingOrigin, granted, false);
        pendingCallback = null;
        pendingOrigin = null;
    }
}
