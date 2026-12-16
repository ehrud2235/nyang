import { useMemo, useRef, useState } from 'react'
import { navigate } from '../../app/router'
import { useSnapshot, useWorkspace } from '../../app/WorkspaceContext'
import { CATEGORY_LABEL, PRODUCT_STATUS_LABEL } from '../../domain/labels'
import { CATEGORIES, PRODUCT_STATUSES, type Product } from '../../domain/types'
import {
  emptyProductForm,
  productToForm,
  validateProduct,
  type FieldErrors,
  type ProductFormValues,
} from '../../domain/validation'
import { createProduct, updateProduct } from '../../services/productService'
import { Button, LinkButton } from '../components/Button'
import { Card, PageHeader } from '../components/display'
import { DateField, MoneyField, SelectField, TextAreaField, TextField, focusFirstError } from '../components/fields'
import { toast } from '../components/toast'
import { NotFoundPage } from './NotFoundPage'

const FIELD_ORDER = ['name', 'category', 'status', 'brand', 'modelName', 'serialNumber', 'purchaseDate', 'purchasePrice', 'purchasePlace', 'description']

function unique(values: string[]): string[] {
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'))
}

export function ProductFormPage({ productId }: { productId?: string }) {
  const snap = useSnapshot()
  const { run, today } = useWorkspace()
  const existing = productId ? snap.products.find((p) => p.id === productId) : undefined
  const [values, setValues] = useState<ProductFormValues>(() => (existing ? productToForm(existing) : emptyProductForm()))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saving, setSaving] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const places = useMemo(() => unique(snap.products.map((p) => p.purchasePlace)), [snap.products])
  const brands = useMemo(() => unique(snap.products.map((p) => p.brand)), [snap.products])

  if (productId && !existing) return <NotFoundPage message="수정할 물건을 찾을 수 없습니다." />

  const set = (key: keyof ProductFormValues) => (v: string) => {
    setValues((s) => ({ ...s, [key]: v }))
    if (errors[key]) setErrors(({ [key]: _removed, ...rest }) => rest)
  }
  const bind = (key: keyof ProductFormValues) => ({
    value: values[key],
    onChange: (e: { target: { value: string } }) => set(key)(e.target.value),
    error: errors[key],
  })

  const showErrors = (errs: FieldErrors) => {
    setErrors(errs)
    requestAnimationFrame(() => focusFirstError(formRef.current, FIELD_ORDER, errs))
  }

  const submit = async () => {
    const check = validateProduct(values, today)
    if (!check.ok) return showErrors(check.errors)
    setSaving(true)
    if (existing) {
      const r = await run((ctx) => updateProduct(ctx, existing.id, values))
      setSaving(false)
      if (!r.ok) return r.fields && showErrors(r.fields)
      toast.success(r.value.diff.length ? '변경 내용을 저장했습니다' : '변경된 내용이 없습니다')
      navigate({ name: 'product', id: existing.id }, { replace: true })
    } else {
      const r = await run((ctx) => createProduct(ctx, values), { success: '물건을 등록했습니다' })
      setSaving(false)
      if (!r.ok) return r.fields && showErrors(r.fields)
      navigate({ name: 'product', id: (r.value as Product).id }, { replace: true })
    }
  }

  const errorCount = Object.keys(errors).length
  const cancelHref = existing ? `#/products/${encodeURIComponent(existing.id)}` : '#/products'

  return (
    <>
      <PageHeader title={existing ? '물건 정보 수정' : '물건 등록'} subtitle={existing ? existing.name : '제품명만 필수입니다. 아는 정보만 입력하세요.'} />
      <form
        ref={formRef}
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (!saving) void submit()
        }}
        className="space-y-5"
        aria-label={existing ? '물건 정보 수정' : '물건 등록'}
      >
        {errorCount > 0 && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            입력값 {errorCount}개를 확인해 주세요.
          </div>
        )}

        <Card className="p-5">
          <h2 className="mb-4 text-base font-bold">기본 정보</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField label="제품명" name="name" required maxLength={100} autoComplete="off" placeholder="예: 무선 이어폰" className="sm:col-span-2" {...bind('name')} />
            <SelectField label="카테고리" name="category" {...bind('category')}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </SelectField>
            {existing ? (
              <SelectField label="상태" name="status" hint="반품 완료·판매·폐기로 바꾸면 할 일 목록에서 빠집니다." {...bind('status')}>
                {PRODUCT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {PRODUCT_STATUS_LABEL[s]}
                  </option>
                ))}
              </SelectField>
            ) : (
              <div className="hidden sm:block" />
            )}
            <TextField label="제조사" name="brand" maxLength={60} list="brand-options" autoComplete="off" placeholder="예: 삼성전자" {...bind('brand')} />
            <TextField label="모델명" name="modelName" maxLength={60} autoComplete="off" {...bind('modelName')} />
            <TextField label="시리얼 번호" name="serialNumber" maxLength={60} autoComplete="off" hint="수리·보증 접수 때 필요할 수 있어요." {...bind('serialNumber')} />
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="mb-4 text-base font-bold">구매 정보</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <DateField label="구매일" name="purchaseDate" max={today} {...bind('purchaseDate')} />
            <MoneyField label="구매가격 (원)" name="purchasePrice" value={values.purchasePrice} onChange={set('purchasePrice')} error={errors.purchasePrice} />
            <TextField label="구매처" name="purchasePlace" maxLength={60} list="place-options" autoComplete="off" placeholder="예: 온라인 쇼핑몰, 동네 전자상가" className="sm:col-span-2" {...bind('purchasePlace')} />
            <TextAreaField label="메모" name="description" maxLength={2000} rows={3} placeholder="색상, 구성품, 주문번호 등" className="sm:col-span-2" {...bind('description')} />
          </div>
        </Card>

        <datalist id="place-options">
          {places.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <datalist id="brand-options">
          {brands.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>

        <div className="sticky bottom-20 z-10 flex justify-end gap-2 rounded-2xl border border-line bg-white/95 p-3 shadow-lg backdrop-blur lg:bottom-4">
          <LinkButton href={cancelHref}>취소</LinkButton>
          <Button type="submit" variant="primary" disabled={saving} className="min-w-28">
            {saving ? '저장 중…' : existing ? '변경 내용 저장' : '등록하기'}
          </Button>
        </div>
      </form>
    </>
  )
}
