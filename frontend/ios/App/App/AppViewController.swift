import Capacitor
import WebKit

/// 앱 안에 둔 플러그인을 등록하는 첫 화면
class AppViewController: CAPBridgeViewController {
    /// 웹 방식 전체 화면은 앱 내부 주소가 적힌 안내가 뜨고 돌지 않는다. 꺼서 iOS 기본 플레이어로 열리게 한다
    override func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let configuration = super.webViewConfiguration(for: instanceConfiguration)
        configuration.preferences.isElementFullscreenEnabled = false
        return configuration
    }

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(LoginWindowPlugin())
        // 화면 왼쪽 끝에서 밀면 앞 화면으로 간다
        webView?.allowsBackForwardNavigationGestures = true
    }
}
