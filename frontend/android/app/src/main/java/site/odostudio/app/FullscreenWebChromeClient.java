package site.odostudio.app;

import android.app.Activity;
import android.content.pm.ActivityInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebChromeClient;

/** 영상 전체 화면. Capacitor의 처리는 전체 화면을 받자마자 끝내므로 직접 화면을 덮는다 */
class FullscreenWebChromeClient extends BridgeWebChromeClient {

    private final Activity activity;
    private View screen;
    private CustomViewCallback callback;

    FullscreenWebChromeClient(Bridge bridge) {
        super(bridge);
        activity = bridge.getActivity();
    }

    @Override
    public void onShowCustomView(View view, CustomViewCallback callback) {
        if (screen != null) {
            callback.onCustomViewHidden();
            return;
        }
        screen = view;
        this.callback = callback;
        paintBackground();
        decor().addView(view, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        bars().setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars().hide(WindowInsetsCompat.Type.systemBars());
        // 휴대폰에서 자동 회전을 끄면 돌지 않는다
        activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_USER);
    }

    @Override
    public void onHideCustomView() {
        if (screen == null) return;
        decor().removeView(screen);
        screen = null;
        paintBackground();
        bars().show(WindowInsetsCompat.Type.systemBars());
        activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        callback.onCustomViewHidden();
        callback = null;
    }

    /** 재생하기 전에 보이는 WebView의 회색 재생 그림을 투명한 그림으로 바꾼다. null을 주면 회색 그림이 나온다 */
    @Override
    public Bitmap getDefaultVideoPoster() {
        return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
    }

    /** 카메라 구멍 옆자리에는 창의 바탕이 보인다. Capacitor가 화면을 돌릴 때 흰색으로 되돌리므로 돌린 뒤에도 부른다 */
    void paintBackground() {
        activity.getWindow().setBackgroundDrawable(new ColorDrawable(screen == null ? Color.WHITE : Color.BLACK));
    }

    private ViewGroup decor() {
        return (ViewGroup) activity.getWindow().getDecorView();
    }

    private WindowInsetsControllerCompat bars() {
        Window window = activity.getWindow();
        return WindowCompat.getInsetsController(window, window.getDecorView());
    }
}
