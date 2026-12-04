#!/usr/bin/env bash
# 측정 중에 올린 영상 파일을 R2에서 지운다. 13_LoadTest_spec.md "지우는 순서"의 R2 삭제 단계다.
#   ./r2-delete.sh <r2_keys.txt>           확인만 한다(목록의 키가 버킷에 몇 개 있는지)
#   ./r2-delete.sh <r2_keys.txt> --apply   버킷 이름과 개수를 보여 주고 yes를 받은 뒤 지운다
# cleanup_prepare.sql이 만든 r2_keys.txt로, cleanup.sql을 돌리기 전에 실행한다.
# 필요한 환경 변수(README "R2 측정 영상 지우기"):
#   R2_ENDPOINT, R2_BUCKET               S3 API 주소와 버킷 이름(비밀값 아님)
#   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY   R2 전용 토큰의 키. read -rsp로 넣는다
# 무엇을 왜 하는지는 14_Infra_spec.md "부하 머신 준비"에 있다.
set -euo pipefail

PREFIX="practice-videos/"
# 앱이 만드는 키 모양(PracticeVideo): practice-videos/{영상ID}/{UUID}
KEY_PATTERN='^practice-videos/[0-9]+/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
BATCH=1000 # delete-objects 한 번에 지울 수 있는 최대 개수

usage() {
  echo "사용법: $0 <r2_keys.txt> [--apply]" >&2
  exit 2
}

keys_file="${1:-}"
mode="check"
[[ -n "${keys_file}" ]] || usage
if [[ $# -eq 2 ]]; then
  [[ "$2" == "--apply" ]] || usage
  mode="apply"
elif [[ $# -ne 1 ]]; then
  usage
fi
[[ -f "${keys_file}" ]] || { echo "키 파일이 없다: ${keys_file}" >&2; exit 1; }

for var in R2_ENDPOINT R2_BUCKET AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY; do
  if [[ -z "${!var:-}" ]]; then
    echo "환경 변수 ${var}가 없다(README 참고)" >&2
    exit 1
  fi
done
export AWS_DEFAULT_REGION="auto" # R2의 리전 이름

# 1. 모양 확인. 한 줄이라도 틀리면 아무것도 하지 않는다.
bad="$(grep -nvE "${KEY_PATTERN}" "${keys_file}" || true)"
if [[ -n "${bad}" ]]; then
  echo "키 모양이 아닌 줄이 있어 멈춘다(아무것도 지우지 않았다):" >&2
  echo "${bad}" | head -n 5 >&2
  exit 1
fi
total="$(grep -c . "${keys_file}" || true)"
if [[ "${total}" -eq 0 ]]; then
  echo "키 파일이 비어 있다. 지울 것이 없다."
  exit 0
fi

work="$(mktemp -d)"
trap 'rm -rf "${work}"' EXIT
sort -u "${keys_file}" > "${work}/wanted"

s3api() {
  aws s3api --endpoint-url "${R2_ENDPOINT}" "$@"
}

# 목록의 키 중 버킷에 있는 것을 $1에 적는다. 접두사 아래 목록을 한 번에 받는다(CLI가 페이지를 넘긴다).
list_present() {
  s3api list-objects-v2 --bucket "${R2_BUCKET}" --prefix "${PREFIX}" \
    --query 'Contents[].Key' --output text \
    | tr '\t' '\n' | { grep -vxE 'None|' || true; } | sort -u > "${work}/bucket"
  comm -12 "${work}/wanted" "${work}/bucket" > "$1"
}

list_present "${work}/present"
present="$(wc -l < "${work}/present" | tr -d ' ')"
wanted="$(wc -l < "${work}/wanted" | tr -d ' ')"
echo "버킷 ${R2_BUCKET}: 목록 ${wanted}개 중 있음 ${present}개, 없음 $((wanted - present))개"

if [[ "${mode}" == "check" ]]; then
  echo "확인만 했다. 지우려면 --apply를 붙인다."
  exit 0
fi
if [[ "${present}" -eq 0 ]]; then
  echo "지울 파일이 없다."
  exit 0
fi

# 2. 지우기. 되돌릴 수 없으므로 한 번 더 묻는다.
echo "버킷 ${R2_BUCKET}에서 ${present}개를 영구히 지운다. 계속하려면 yes를 입력한다:"
read -r answer
if [[ "${answer}" != "yes" ]]; then
  echo "지우지 않았다."
  exit 1
fi

split -l "${BATCH}" "${work}/present" "${work}/batch."
for batch in "${work}"/batch.*; do
  # 키는 위에서 모양을 확인해 JSON에 그대로 넣어도 된다(따옴표나 역슬래시가 없다).
  objects="$(sed 's/.*/{"Key":"&"}/' "${batch}" | paste -sd, -)"
  errors="$(s3api delete-objects --bucket "${R2_BUCKET}" \
    --delete "{\"Objects\":[${objects}],\"Quiet\":true}" \
    --query 'Errors' --output text)"
  if [[ -n "${errors}" && "${errors}" != "None" ]]; then
    echo "지우지 못한 키가 있다:" >&2
    echo "${errors}" | head -n 5 >&2
  fi
done

# 3. 다시 확인. 남은 키가 있으면 실패로 끝낸다.
list_present "${work}/left"
left="$(wc -l < "${work}/left" | tr -d ' ')"
echo "지운 뒤 버킷에 남은 목록의 키: ${left}개"
if [[ "${left}" -ne 0 ]]; then
  head -n 5 "${work}/left" >&2
  exit 1
fi
echo "완료: ${present}개를 지웠다."
