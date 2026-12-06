import { useEffect, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Send, X } from 'lucide-react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { Button } from '@/components/ui';
import {
  formatIntegerWithDots,
  formatVnd,
  parseFormattedDigits,
} from '@/features/provider/utils/offerFormat';
import type { CreateQuotePayload, QuoteResponse } from '@/types/booking';
import {
  createQuoteSchema,
  toCreateQuotePayload,
  type CreateQuoteFormValues,
} from '../schemas/quoteSchema';
import styles from './QuoteComponents.module.css';

export interface QuoteEditorFormProps {
  mode: 'initial' | 'revise';
  baseQuote?: QuoteResponse | null;
  submitting?: boolean;
  onCancel?: () => void;
  onSubmitPayload: (payload: CreateQuotePayload) => Promise<void> | void;
}

function buildDefaultValues(baseQuote?: QuoteResponse | null): CreateQuoteFormValues {
  if (!baseQuote || baseQuote.items.length === 0) {
    return {
      diagnosisNote: '',
      items: [
        {
          itemType: 'LABOR',
          name: '',
          quantity: undefined as unknown as number,
          unitPrice: undefined as unknown as number,
          description: '',
        },
      ],
    };
  }

  return {
    diagnosisNote: baseQuote.diagnosisNote,
    items: baseQuote.items.map((item) => ({
      itemType: item.itemType,
      name: item.name,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      description: item.description ?? '',
    })),
  };
}

export function QuoteEditorForm({
  mode,
  baseQuote = null,
  submitting = false,
  onCancel,
  onSubmitPayload,
}: QuoteEditorFormProps) {
  const {
    register,
    control,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isDirty },
  } = useForm<CreateQuoteFormValues>({
    resolver: zodResolver(createQuoteSchema),
    defaultValues: buildDefaultValues(baseQuote),
  });

  const prevBaseQuoteIdRef = useRef<string | null>(baseQuote?.id ?? null);
  const [pendingExternalQuote, setPendingExternalQuote] = useState<QuoteResponse | null>(null);

  useEffect(() => {
    const nextId = baseQuote?.id ?? null;
    if (prevBaseQuoteIdRef.current !== nextId) {
      prevBaseQuoteIdRef.current = nextId;
      if (isDirty) {
        setPendingExternalQuote(baseQuote ?? null);
      } else {
        setPendingExternalQuote(null);
        reset(buildDefaultValues(baseQuote));
      }
    }
  }, [baseQuote, isDirty, reset]);

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'items',
  });

  const watchedItems = watch('items');
  const provisionalTotal = watchedItems.reduce((sum, item) => {
    const qty = Number(item?.quantity) || 0;
    const price = Number(item?.unitPrice) || 0;
    if (!Number.isFinite(qty) || !Number.isFinite(price) || qty < 0 || price < 0) return sum;
    return sum + qty * price;
  }, 0);

  const onFormSubmit = async (values: CreateQuoteFormValues) => {
    await onSubmitPayload(toCreateQuotePayload(values));
  };

  return (
    <form
      className={styles.editorForm}
      onSubmit={(e) => void handleSubmit(onFormSubmit)(e)}
      noValidate
    >
      {pendingExternalQuote && (
        <div
          role="status"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '10px 12px',
            marginBottom: 12,
            borderRadius: 6,
            border: '1px solid #bbdefb',
            backgroundColor: '#e3f2fd',
            color: '#0d47a1',
            fontSize: 13,
          }}
        >
          <span>
            Báo giá trên hệ thống vừa cập nhật (v{pendingExternalQuote.version}). Bản nháp bạn đang
            nhập vẫn được giữ nguyên.
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                reset(buildDefaultValues(pendingExternalQuote));
                setPendingExternalQuote(null);
              }}
            >
              Đồng bộ bản mới
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setPendingExternalQuote(null)}
            >
              Giữ bản nháp
            </Button>
          </div>
        </div>
      )}
      <div className={styles.editorHeader}>
        <h3>
          {mode === 'initial'
            ? 'Khám xe và lập báo giá chính thức'
            : 'Điều chỉnh chẩn đoán và báo giá (phiên bản mới)'}
        </h3>
        <p>
          {mode === 'initial'
            ? 'Nhập kết quả kiểm tra thực tế và chi tiết công sửa chữa, phụ tùng để khách hàng duyệt.'
            : 'Hệ thống sẽ tạo phiên bản báo giá mới để khách xác nhận lại. Nếu đang có bản chờ duyệt trước đó, bản chờ cũ sẽ được hủy tự động.'}
        </p>
      </div>

      <div className={styles.fieldGroup}>
        <label htmlFor="quote-diagnosis-note" className={styles.fieldLabel}>
          Nội dung chẩn đoán*
        </label>
        <textarea
          id="quote-diagnosis-note"
          className={styles.textarea}
          placeholder="Mô tả rõ tình trạng hư hỏng và phương án xử lý..."
          {...register('diagnosisNote')}
        />
        {errors.diagnosisNote && (
          <span className={styles.errorMsg}>{errors.diagnosisNote.message}</span>
        )}
      </div>

      <div className={styles.fieldGroup}>
        <span className={styles.fieldLabel}>Danh sách hạng mục báo giá*</span>
        <div className={styles.itemsList}>
          {fields.map((field, index) => {
            const itemErr = errors.items?.[index];
            return (
              <div key={field.id} className={styles.itemRowCard}>
                <div className={styles.itemRowGrid}>
                  <select
                    aria-label={`Loại hạng mục ${index + 1}`}
                    className={styles.controlInput}
                    {...register(`items.${index}.itemType`)}
                  >
                    <option value="LABOR">Công sửa</option>
                    <option value="PART">Phụ tùng</option>
                  </select>

                  <input
                    type="text"
                    aria-label={`Tên hạng mục ${index + 1}`}
                    placeholder="Tên công sửa / phụ tùng*"
                    className={styles.controlInput}
                    {...register(`items.${index}.name`)}
                  />

                  <Controller
                    control={control}
                    name={`items.${index}.quantity`}
                    render={({ field: qtyField }) => (
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`Số lượng ${index + 1}`}
                        placeholder="Số lượng"
                        className={styles.controlInput}
                        name={qtyField.name}
                        ref={qtyField.ref}
                        onBlur={qtyField.onBlur}
                        value={
                          qtyField.value == null || Number.isNaN(qtyField.value)
                            ? ''
                            : String(qtyField.value)
                        }
                        onChange={(e) => qtyField.onChange(parseFormattedDigits(e.target.value))}
                      />
                    )}
                  />

                  <Controller
                    control={control}
                    name={`items.${index}.unitPrice`}
                    render={({ field: priceField }) => (
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`Đơn giá ${index + 1}`}
                        placeholder="Đơn giá (VNĐ)"
                        className={styles.controlInput}
                        name={priceField.name}
                        ref={priceField.ref}
                        onBlur={priceField.onBlur}
                        value={formatIntegerWithDots(priceField.value)}
                        onChange={(e) => priceField.onChange(parseFormattedDigits(e.target.value))}
                      />
                    )}
                  />

                  <button
                    type="button"
                    className={styles.removeItemBtn}
                    disabled={fields.length <= 1}
                    onClick={() => remove(index)}
                    aria-label={`Xóa hạng mục ${index + 1}`}
                    title="Xóa hạng mục"
                  >
                    <X size={15} />
                  </button>
                </div>

                <input
                  type="text"
                  aria-label={`Mô tả hạng mục ${index + 1}`}
                  placeholder="Mô tả chi tiết (không bắt buộc)"
                  className={styles.controlInput}
                  {...register(`items.${index}.description`)}
                />

                {(itemErr?.name ||
                  itemErr?.quantity ||
                  itemErr?.unitPrice ||
                  itemErr?.description) && (
                  <span className={styles.errorMsg}>
                    {itemErr.name?.message ||
                      itemErr.quantity?.message ||
                      itemErr.unitPrice?.message ||
                      itemErr.description?.message}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {typeof errors.items?.message === 'string' && (
          <span className={styles.errorMsg}>{errors.items.message}</span>
        )}

        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<Plus size={14} />}
            onClick={() =>
              append({
                itemType: 'PART',
                name: '',
                quantity: undefined as unknown as number,
                unitPrice: undefined as unknown as number,
                description: '',
              })
            }
          >
            Thêm hạng mục
          </Button>
        </div>
      </div>

      <div className={styles.editorFooter}>
        <div>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Tạm tính trên giao diện</span>
          <small>Tổng tiền chính thức được máy chủ xác nhận khi gửi báo giá.</small>
        </div>
        <strong>{formatVnd(provisionalTotal)}</strong>
      </div>

      <div className={styles.editorActions}>
        {onCancel && (
          <Button type="button" variant="secondary" disabled={submitting} onClick={onCancel}>
            Hủy chỉnh sửa
          </Button>
        )}
        <Button type="submit" loading={submitting} leftIcon={<Send size={15} />}>
          {mode === 'initial' ? 'Gửi báo giá chính thức' : 'Gửi phiên bản báo giá mới'}
        </Button>
      </div>
    </form>
  );
}
