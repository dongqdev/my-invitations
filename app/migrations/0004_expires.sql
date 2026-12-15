-- Phase 3 관리자 페이지: 저장형 만료예정일(expires_at).
--
-- invitation_meta에 nullable 컬럼 expires_at(epoch ms)을 추가한다.
--   - NULL  = 운영자가 따로 지정하지 않음 → 자동삭제/표시는 "예식일 + 3일"로 폴백 계산.
--   - 숫자  = 운영자가 /admin에서 지정·연장한 만료 인스턴트(override). 이 값이 있으면
--            예식일과 무관하게 이 시각을 기준으로 자동삭제한다.
-- 기존 행은 전부 NULL이 되어 종전 동작(예식+3일)이 그대로 유지된다.
ALTER TABLE invitation_meta ADD COLUMN expires_at INTEGER;
