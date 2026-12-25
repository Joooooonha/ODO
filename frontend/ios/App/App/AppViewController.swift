import Capacitor

/// 앱 안에 둔 플러그인을 등록하는 첫 화면
class AppViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(LoginWindowPlugin())
        // 화면 왼쪽 끝에서 밀면 앞 화면으로 간다
        webView?.allowsBackForwardNavigationGestures = true
    }
}
