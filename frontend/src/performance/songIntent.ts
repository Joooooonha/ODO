import { create } from 'zustand';

/** 영상 올리기 화면의 "곡 만들기"가 곡 탭을 열면서 만들기 시트를 함께 열게 하는 표시. 곡 탭이 한 번 읽고 지운다 */
export const useSongIntent = create<{ create: boolean }>(() => ({ create: false }));
