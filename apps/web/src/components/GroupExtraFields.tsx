'use client';

/**
 * The optional group fields shared by "new group" and "group settings":
 * description, tag, cover colour, trip dates and budget, event template and
 * Split-or-Share mode. Which ones show depends on the group type, the same way
 * the phone does it. Controlled; the pages own the values and the saving.
 */

import { sanitiseMinorInput, type CurrencyCode } from '@waves/core';

import { useStrings } from '@/i18n-context';
import {
  DatesCheck,
  EVENT_TEMPLATE_IDS,
  GROUP_COVER_COLORS,
  GROUP_DESCRIPTION_MAX,
  GROUP_TAG_MAX,
  checkTripDates,
  hasDates,
  isPoolable,
  type GroupExtras,
} from '@/lib/groupSetup';

export function GroupExtraFields({
  type,
  currency,
  value,
  onChange,
  disabled = false,
  /** Settings may not edit the mode once there is a ledger worth protecting; creation always may. */
  showMode = true,
}: {
  type: string;
  currency: string;
  value: GroupExtras;
  onChange: (next: GroupExtras) => void;
  disabled?: boolean;
  showMode?: boolean;
}) {
  const { t } = useStrings();
  const g = t.groupsDepth;
  const set = (patch: Partial<GroupExtras>) => onChange({ ...value, ...patch });
  const dates = checkTripDates(value.startDate, value.endDate);
  const templateNames: Record<(typeof EVENT_TEMPLATE_IDS)[number], string> = {
    wedding_in: g.templateWeddingIn,
    wedding_west: g.templateWeddingWest,
    birthday: g.templateBirthday,
    other: g.templateOther,
  };

  return (
    <>
      <label className="field">
        <span className="field-label">{g.descriptionLabel}</span>
        <textarea
          value={value.description}
          maxLength={GROUP_DESCRIPTION_MAX}
          rows={2}
          disabled={disabled}
          onChange={(event) => set({ description: event.target.value })}
        />
      </label>

      <label className="field">
        <span className="field-label">{g.tagLabel}</span>
        <input
          value={value.tag}
          maxLength={GROUP_TAG_MAX}
          disabled={disabled}
          autoComplete="off"
          onChange={(event) => set({ tag: event.target.value })}
        />
      </label>

      <div className="field" role="group" aria-label={g.colorLabel}>
        <span className="field-label">{g.colorLabel}</span>
        <div className="people">
          <button
            type="button"
            className="chip"
            aria-pressed={value.color === null}
            disabled={disabled}
            onClick={() => set({ color: null })}
          >
            {g.colorDefault}
          </button>
          {GROUP_COVER_COLORS.map((key) => (
            <button
              key={key}
              type="button"
              className="chip"
              aria-pressed={value.color === key}
              aria-label={key}
              disabled={disabled}
              onClick={() => set({ color: key })}
            >
              <span
                className="avatar"
                aria-hidden
                data-cover={key}
                style={{ width: 20, height: 20, borderRadius: 6 }}
              />
            </button>
          ))}
        </div>
      </div>

      {type === 'event' ? (
        <div className="field" role="group" aria-label={g.templateLabel}>
          <span className="field-label">{g.templateLabel}</span>
          <div className="people">
            <button
              type="button"
              className="chip"
              aria-pressed={value.template === null}
              disabled={disabled}
              onClick={() => set({ template: null })}
            >
              {g.templateNone}
            </button>
            {EVENT_TEMPLATE_IDS.map((id) => (
              <button
                key={id}
                type="button"
                className="chip"
                aria-pressed={value.template === id}
                disabled={disabled}
                onClick={() => set({ template: id })}
              >
                {templateNames[id]}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {hasDates(type) ? (
        <div className="field" role="group" aria-label={g.datesLabel}>
          <span className="field-label">{g.datesLabel}</span>
          <div className="row-field">
            <label>
              <span className="faint">{g.startLabel}</span>
              <input
                type="date"
                value={value.startDate}
                disabled={disabled}
                aria-invalid={dates === DatesCheck.Incomplete || dates === DatesCheck.Order}
                onChange={(event) => set({ startDate: event.target.value })}
              />
            </label>
            <label>
              <span className="faint">{g.endLabel}</span>
              <input
                type="date"
                value={value.endDate}
                min={value.startDate || undefined}
                disabled={disabled}
                aria-invalid={dates === DatesCheck.Incomplete || dates === DatesCheck.Order}
                onChange={(event) => set({ endDate: event.target.value })}
              />
            </label>
          </div>
          {dates === DatesCheck.Incomplete ? (
            <p role="alert" className="error">
              {g.datesIncomplete}
            </p>
          ) : null}
          {dates === DatesCheck.Order ? (
            <p role="alert" className="error">
              {g.datesOrder}
            </p>
          ) : null}
        </div>
      ) : null}

      {type === 'trip' ? (
        <label className="field">
          <span className="field-label">
            {g.budgetLabel} ({currency})
          </span>
          <input
            inputMode="decimal"
            value={value.budget}
            disabled={disabled}
            onChange={(event) =>
              set({ budget: sanitiseMinorInput(event.target.value, currency as CurrencyCode) })
            }
          />
          <span className="faint">{g.budgetBody}</span>
        </label>
      ) : null}

      {showMode && isPoolable(type) ? (
        <div className="field" role="group" aria-label={g.modeLabel}>
          <span className="field-label">{g.modeLabel}</span>
          <div className="people">
            <button
              type="button"
              className="chip"
              aria-pressed={value.mode === 'split'}
              disabled={disabled}
              onClick={() => set({ mode: 'split' })}
            >
              {g.modeSplit}
            </button>
            <button
              type="button"
              className="chip"
              aria-pressed={value.mode === 'pool'}
              disabled={disabled}
              onClick={() => set({ mode: 'pool' })}
            >
              {g.modePool}
            </button>
          </div>
          <span className="faint">{value.mode === 'pool' ? g.modePoolBody : g.modeSplitBody}</span>
        </div>
      ) : null}
    </>
  );
}
