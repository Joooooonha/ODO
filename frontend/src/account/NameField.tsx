import { TextField } from '../ui/form/TextField';
import { NAME_MAX_LENGTH } from './name';

/** 이름 칸. 이름 확인 화면과 이름 바꾸기 시트가 같이 쓴다 */
export function NameField() {
  return (
    <TextField
      name="name"
      label="이름"
      maxLength={NAME_MAX_LENGTH}
      description="한글과 영문만, 20자까지"
      autoComplete="name"
    />
  );
}
