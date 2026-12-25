package site.odostudio.app;

import android.content.res.Configuration;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private FullscreenWebChromeClient chromeClient;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // 휴대폰에 WebView가 없으면 Capacitor가 bridge를 만들지 않고 안내 화면을 보인다
        if (bridge == null) return;
        chromeClient = new FullscreenWebChromeClient(bridge);
        bridge.getWebView().setWebChromeClient(chromeClient);
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (chromeClient != null) chromeClient.paintBackground();
    }
}
