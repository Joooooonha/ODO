-- 앱 로그인. 15_MobileApp_spec.md의 "데이터".

-- 앱으로 돌아가는 주소는 브라우저 기록이나 다른 앱에 노출될 수 있어 토큰 대신 일회용 코드를 싣는다.
-- 원문이 아니라 SHA-256 해시(hex)만 저장한다. 서버가 여러 대일 수 있어 서버 메모리가 아니라 DB에 둔다.
CREATE TABLE app_login_code (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id     BIGINT      NOT NULL REFERENCES account (id),
    code_hash      CHAR(64)    NOT NULL,
    code_challenge CHAR(43)    NOT NULL,
    new_account    BOOLEAN     NOT NULL,
    expires_at     TIMESTAMPTZ NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL,
    CONSTRAINT uk_app_login_code_hash UNIQUE (code_hash)
);

CREATE INDEX idx_app_login_code_expires_at ON app_login_code (expires_at);

-- client: 웹 토큰과 앱 토큰은 자기 쪽 API에서만 받는다. 배포하는 동안 옛 서버가 넣는 행도 웹 토큰으로 남도록 기본값을 둔다.
-- parent_id: 어느 토큰을 받고 발급했는지. 앱의 응답 유실을 판단한다. 만료 행 정리가 부모를 먼저 지우므로 FK를 걸지 않는다.
ALTER TABLE refresh_token
    ADD COLUMN client    VARCHAR(10) NOT NULL DEFAULT 'WEB',
    ADD COLUMN parent_id BIGINT,
    ADD CONSTRAINT ck_refresh_token_client CHECK (client IN ('WEB', 'APP'));
