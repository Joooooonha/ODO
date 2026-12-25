import Capacitor

/// 앱 안에 둔 플러그인을 등록하는 첫 화면
class AppViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(LoginWindowPlugin())
    }
}
