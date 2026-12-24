package net.agapeapp.app;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Members' photos stay private: no screenshots or screen recordings of the app
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        super.onCreate(savedInstanceState);
        // The bridge is missing when the phone has no usable WebView
        if (getBridge() != null) getBridge().getWebView().setWebChromeClient(new AgapeWebChromeClient(getBridge()));
    }
}
