import { TextArea } from '../ui/form/TextArea';
import { TextField } from '../ui/form/TextField';

/** 연습실 입력칸. 일정의 연습실 시트와 연습실 등록, 수정 화면이 함께 쓴다. 03_Schedule_spec.md "연습실 등록과 수정" */
export function RoomFields() {
  return (
    <>
      <TextField name="name" label="이름" placeholder="합정 A룸" maxLength={50} />
      <TextField name="address" label="주소" maxLength={50} />
      {/* 팀이 함께 쓰는 출입 번호라 글자를 가리지 않는다 */}
      <TextField name="password" label="비밀번호" maxLength={50} />
      <TextField name="rentalFee" label="대관비" unit="원" inputMode="numeric" />
      <TextArea name="memo" label="메모" maxLength={300} />
    </>
  );
}
