/**
 * 글자 수. 서버와 같이 NFC로 합친 뒤 유니코드 코드 포인트로 센다(02_TeamSpace_spec.md, 06_Performance_spec.md).
 * 맥에서 복사한 한글은 자모로 풀어 쓴(NFD) 채로 들어와, 그대로 세면 한 글자가 여러 개로 세져 서버와 어긋난다.
 * 글자 수 표시와 길이 검사가 모두 이 함수를 쓴다.
 */
export function countChars(value: string): number {
  return [...value.normalize('NFC')].length;
}
