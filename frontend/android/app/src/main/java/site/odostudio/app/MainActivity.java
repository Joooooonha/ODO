package site.odostudio.app;

import android.content.res.Configuration;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.util.Objects;

public class MainActivity extends BridgeActivity {

    private FullscreenWebChromeClient chromeClient;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // 휴대폰에 WebView가 없으면 Capacitor가 bridge를 만들지 않고 안내 화면을 보인다
        if (bridge == null) return;
        chromeClient = new FullscreenWebChromeClient(bridge);
        bridge.getWebView().setWebChromeClient(chromeClient);
        leaveFromErrorPage();
    }

    /** 안내 페이지(server.errorPath)에는 뒤로 가기를 받는 화면 코드가 없다. 그 페이지에서만 여기서 받아 홈 화면으로 내보낸다 */
    private void leaveFromErrorPage() {
        OnBackPressedCallback leave = new OnBackPressedCallback(false) {
            @Override
            public void handleOnBackPressed() {
                moveTaskToBack(true);
            }
        };
        // 나중에 등록한 것이 먼저 받는다. Capacitor의 뒤로 가기는 super.onCreate에서 등록됐다
        getOnBackPressedDispatcher().addCallback(this, leave);
        bridge.addWebViewListener(
            new WebViewListener() {
                @Override
                public void onPageStarted(WebView webView) {
                    leave.setEnabled(Objects.equals(webView.getUrl(), bridge.getErrorUrl()));
                }
            }
        );
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (chromeClient != null) chromeClient.paintBackground();
    }
}
