import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { FieldValues, UseFormReturn } from 'react-hook-form';
import { ApiError } from '../api/http';
import { meQuery, updateName } from './me';
import { NAME_ERROR } from './name';

/**
 * 이름 저장. 서버가 이름을 거절하면(INVALID_NAME) 칸 아래에 알리고, 그 밖의 오류는 error에 담는다.
 * 성공하면 true. 입력한 값은 지우지 않는다.
 */
export function useSaveName<TOutput>(form: UseFormReturn<FieldValues, unknown, TOutput>) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<unknown>(null);

  async function save(name: string): Promise<boolean> {
    setError(null);
    try {
      const me = await updateName(name);
      queryClient.setQueryData(meQuery.queryKey, me);
      return true;
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'INVALID_NAME') {
        form.setError('name', { message: NAME_ERROR }, { shouldFocus: true });
      } else {
        setError(failure);
      }
      return false;
    }
  }

  return { save, error };
}
