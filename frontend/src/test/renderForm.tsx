import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { FieldValues } from 'react-hook-form';
import { vi } from 'vitest';
import type { z } from 'zod';
import { Button } from '../ui/Button';
import { Form, useOdoForm } from '../ui/form/Form';

/**
 * 입력 부품을 실제 폼 안에서 그린다. "저장" 버튼을 누르면 검사를 거쳐 onSubmit이 불린다.
 * onSubmit은 검사를 통과한 값(앞뒤 공백을 지운 값)을 받는다.
 */
export function renderForm<TSchema extends z.ZodType<FieldValues>>(
  schema: TSchema,
  defaultValues: z.input<TSchema>,
  fields: ReactNode,
) {
  const onSubmit = vi.fn();
  function Harness() {
    const form = useOdoForm({ schema, defaultValues });
    return (
      <Form form={form} onSubmit={onSubmit}>
        {fields}
        <Button variant="primary" type="submit">
          저장
        </Button>
      </Form>
    );
  }
  return { ...render(<Harness />), onSubmit };
}
