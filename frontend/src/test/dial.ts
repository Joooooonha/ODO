import { fireEvent, screen, within } from '@testing-library/react';

// 시각과 연습 시간의 다이얼 시트를 여닫고 고르는 도우미. DESIGN.md 6번 "날짜와 시각 입력"

export const dialColumn = (sheet: HTMLElement, name: string) => within(sheet).getByRole('listbox', { name });

export const optionsOf = (sheet: HTMLElement, name: string) =>
  within(dialColumn(sheet, name))
    .getAllByRole('option')
    .map((option) => option.textContent);

export const selectedOf = (sheet: HTMLElement, name: string) =>
  within(dialColumn(sheet, name)).getByRole('option', { selected: true }).textContent;

export function choose(sheet: HTMLElement, column: string, option: string) {
  fireEvent.click(within(dialColumn(sheet, column)).getByRole('option', { name: option }));
}

export function confirm(sheet: HTMLElement) {
  fireEvent.click(within(sheet).getByRole('button', { name: '확인' }));
}

/** 누르면 시트가 열리는 칸을 열고 시트를 돌려준다 */
export function openDial(trigger: HTMLElement, title: string) {
  fireEvent.click(trigger);
  return screen.getByRole('dialog', { name: title });
}
