/** aria-describedby에 넣을 id 목록. 없으면 속성을 두지 않는다 */
export function joinIds(...ids: (string | false | null | undefined)[]): string | undefined {
  return ids.filter(Boolean).join(' ') || undefined;
}
