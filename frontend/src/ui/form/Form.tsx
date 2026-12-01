import { zodResolver } from '@hookform/resolvers/zod';
import type { ReactNode } from 'react';
import {
  FormProvider,
  useForm,
  type DefaultValues,
  type FieldValues,
  type Resolver,
  type UseFormReturn,
} from 'react-hook-form';
import type { z } from 'zod';
import { trimStrings } from './trimStrings';

// 폼 규칙. DESIGN.md 6번 "입력칸": 앞뒤 공백은 보내기 전에 지우고, 제출할 때 오류가 있으면 첫 오류 칸으로 포커스를 옮긴다.
// 검사 규칙은 화면마다 Zod 스키마로 정한다.

/**
 * 폼 상태. 앞뒤 공백을 지운 값으로 검사하고, onSubmit에도 그 값을 넘긴다.
 * 첫 오류 칸은 화면에 놓인(등록된) 순서다. 처음 검사는 제출할 때 하고, 그 뒤로는 고칠 때마다 다시 한다.
 */
// 폼 상태를 만드는 훅과 그리는 부품을 한 곳에 둔다(고쳐 쓰기가 이 파일만 새로 불러오지 못해도 괜찮다)
// eslint-disable-next-line react-refresh/only-export-components
export function useOdoForm<TSchema extends z.ZodType<FieldValues>>({
  schema,
  defaultValues,
}: {
  schema: TSchema;
  defaultValues: z.input<TSchema>;
}) {
  const validate = zodResolver(schema as never) as unknown as Resolver<FieldValues, unknown, z.output<TSchema>>;
  return useForm<FieldValues, unknown, z.output<TSchema>>({
    resolver: (values, context, options) => validate(trimStrings(values), context, options),
    defaultValues: defaultValues as DefaultValues<FieldValues>,
  });
}

interface FormProps<TOutput> {
  form: UseFormReturn<FieldValues, unknown, TOutput>;
  onSubmit: (values: TOutput) => unknown;
  children: ReactNode;
}

/** 폼. 브라우저 기본 검사 말풍선 대신 칸 아래 오류 문구를 쓴다 */
export function Form<TOutput>({ form, onSubmit, children }: FormProps<TOutput>) {
  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}>
        {children}
      </form>
    </FormProvider>
  );
}
