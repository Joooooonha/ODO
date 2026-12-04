import { useState } from 'react';
import { useController } from 'react-hook-form';
import { DialColumn } from './DialColumn';
import { DialField } from './DialField';

const HALVES = ['오전', '오후'].map((half) => ({ value: half, label: half }));
const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((hour) => ({ value: String(hour), label: `${hour}시` }));
const MINUTES = ['00', '10', '20', '30', '40', '50'].map((minute) => ({ value: minute, label: `${minute}분` }));

/** 빈 칸에서 시트를 열면 시작하는 자리(오후 7:00) */
const FIRST = { half: '오후', hour: '7', minute: '00' };

/** HH:mm을 다이얼의 세 값으로. 비었거나 모양이 다르면 null */
function parse(value: string) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hour = Number(match[1]);
  return { half: hour < 12 ? '오전' : '오후', hour: String(hour % 12 || 12), minute: match[2]! };
}

function join({ half, hour, minute }: typeof FIRST) {
  const hour24 = (Number(hour) % 12) + (half === '오후' ? 12 : 0);
  return `${String(hour24).padStart(2, '0')}:${minute}`;
}

/**
 * 시각: 오전과 오후, 시, 분(10분 단위)을 다이얼 시트에서 고른다. 값은 HH:mm(한국 시간). 검사는 timeValue를 쓴다.
 * 기본 시각 입력(type="time")은 iOS에서 10분 단위가 아닌 분도 고를 수 있어 쓰지 않는다. DESIGN.md 6번 "날짜와 시각 입력"
 */
export function TimeField({ name, label }: { name: string; label: string }) {
  const { field, fieldState } = useController({ name });
  const value = String(field.value ?? '');
  const parsed = parse(value);
  const [draft, setDraft] = useState(FIRST);

  return (
    <DialField
      label={label}
      shown={parsed && `${parsed.half} ${parsed.hour}:${parsed.minute}`}
      placeholder="시각 고르기"
      error={fieldState.error?.message}
      buttonRef={field.ref}
      onOpen={() => setDraft(parsed ?? FIRST)}
      onConfirm={() => {
        // 바꾸지 않고 확인하면 손댄 것으로 치지 않는다(투표 마감은 손댄 값만 보낸다)
        const next = join(draft);
        if (next !== value) field.onChange(next);
      }}
      onClose={field.onBlur}
    >
      <DialColumn
        label="오전과 오후"
        options={HALVES}
        value={draft.half}
        onChange={(half) => setDraft((now) => ({ ...now, half }))}
      />
      <DialColumn
        label="시"
        options={HOURS}
        value={draft.hour}
        onChange={(hour) => setDraft((now) => ({ ...now, hour }))}
      />
      <DialColumn
        label="분"
        options={MINUTES}
        value={draft.minute}
        onChange={(minute) => setDraft((now) => ({ ...now, minute }))}
      />
    </DialField>
  );
}
