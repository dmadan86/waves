'use client';

/**
 * The group's side panel: where the money stands and who to pay, not a second
 * copy of the header. When the group has families it says so: a family settles
 * as one, so the people under it are grouped and the transfer line is explained.
 */

import Link from 'next/link';
import { familyBalanceItems, familyOf, hasFamilies, type GroupUnits } from '@waves/core';
import type { Member } from '@waves/api-client';

import { FillBdi } from '@/components/FillBdi';
import { ValueTick } from '@/components/ValueTick';
import { fill } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { polishStrings } from '@/i18n-polish';
import { shellStrings } from '@/i18n-shell';
import { memberNets } from '@/lib/groupFigures';
import { memberLabel } from '@/lib/memberLabel';
import { money, signedMoney } from '@/lib/money';

interface PanelTransfer {
  from: string;
  to: string;
  amount: bigint;
  currency: string;
}

export function GroupPanel({
  groupId,
  profileId,
  currency,
  units,
  transfers,
  who,
  members,
  net,
  balances,
  spent,
  expenseCount,
  showMoney,
}: {
  groupId: string;
  profileId: string;
  currency: string;
  units: GroupUnits | null | undefined;
  transfers: readonly PanelTransfer[];
  who: (memberId: string) => string;
  members: readonly Member[];
  net: Parameters<typeof memberNets>[0];
  balances: ReadonlyMap<string, bigint>;
  spent: readonly { amount: bigint; currency: string }[];
  expenseCount: number;
  /** False where the page body already shows who pays whom and the balances. */
  showMoney: boolean;
}) {
  const { t, locale, language } = useStrings();
  const sh = shellStrings(language);
  const pl = polishStrings(language);
  const families = hasFamilies(units);
  const nameOf = (member: Member) => memberLabel(member, profileId, t.add.you, t.group.memberLeft);

  const figure = (member: Member) => {
    const nets = memberNets(net, member.id, currency);
    const first = nets[0]?.amount ?? 0n;
    return (
      <span className={`amount ${first > 0n ? 'pos' : first < 0n ? 'neg' : 'zero'}`}>
        <ValueTick
          text={
            nets.length === 0
              ? t.group.settledUp
              : nets.map((n) => signedMoney(n.amount, n.currency, locale)).join(' · ')
          }
        />
      </span>
    );
  };
  const personRow = (member: Member, indented = false) => (
    <li key={member.id} className={`gp-row${indented ? ' gp-indent' : ''}`}>
      <span className="grow">{nameOf(member)}</span>
      {figure(member)}
    </li>
  );

  // The sentence that squares "Family A pays Family B" with "You +$267": a
  // family settles as one, through its settler.
  const first = transfers[0];
  const settlerId = first ? (familyOf(units, first.from) ? first.from : first.to) : null;
  const settlerFamily = settlerId ? familyOf(units, settlerId) : null;
  const settler = members.find((m) => m.id === settlerId);

  return (
    <aside className="detail group-panel" aria-label={t.group.whoPaysWhom}>
      {showMoney ? (
        <section className="gp-section">
          <h2 className="gp-head">{sh.whoPays}</h2>
          {transfers.length === 0 ? (
            <p className="muted gp-square">{sh.allSquare}</p>
          ) : (
            <ul className="gp-list">
              {transfers.slice(0, 4).map((transfer, index) => (
                <li key={index} className="gp-row">
                  <span className="grow">
                    <FillBdi
                      template={t.group.paysWhom}
                      values={{ from: who(transfer.from), to: who(transfer.to) }}
                    />
                  </span>
                  <span className="amount">
                    {money(transfer.amount, transfer.currency, locale)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {families && transfers.length > 0 ? (
            <p className="gp-note">
              {settler && settlerFamily ? (
                <FillBdi
                  template={pl.famNote}
                  values={{ settler: nameOf(settler), family: settlerFamily.name }}
                />
              ) : (
                pl.famNoteGeneric
              )}
            </p>
          ) : null}
          {transfers.length > 0 ? (
            <Link className="btn soft gp-settle" href={`/settle?group=${groupId}`}>
              {sh.settleUp}
            </Link>
          ) : null}
        </section>
      ) : null}

      {showMoney ? (
        <section className="gp-section gp-more">
          <h2 className="gp-head">{sh.members}</h2>
          <ul className="gp-list">
            {families
              ? familyBalanceItems(units, members, balances).map((item) =>
                  item.kind === 'person' ? (
                    personRow(item.member)
                  ) : (
                    <li key={item.id} className="gp-family">
                      <div className="gp-row gp-family-head">
                        <span className="grow">
                          <bdi>{item.name}</bdi>
                        </span>
                        <span
                          className={`amount ${item.balance > 0n ? 'pos' : item.balance < 0n ? 'neg' : 'zero'}`}
                          title={fill(pl.familyTotal, { family: item.name })}
                        >
                          <ValueTick
                            text={
                              item.balance === 0n
                                ? t.group.settledUp
                                : signedMoney(item.balance, currency, locale)
                            }
                          />
                        </span>
                      </div>
                      <ul className="gp-list">
                        {item.members.map((member) => personRow(member, true))}
                      </ul>
                    </li>
                  ),
                )
              : members.slice(0, 6).map((member) => personRow(member))}
          </ul>
          {!families && members.length > 6 ? (
            <Link className="gp-link" href={`/g/${groupId}/members`}>
              {t.members.title}
            </Link>
          ) : null}
        </section>
      ) : null}

      <section className="gp-section gp-more">
        <h2 className="gp-head">{sh.quickStats}</h2>
        <div className="detail-field">
          <span className="k">{sh.totalSpent}</span>
          <span className="v">
            {spent.length === 0
              ? money(0n, currency, locale)
              : spent.map((x) => money(x.amount, x.currency, locale)).join(' · ')}
          </span>
        </div>
        <div className="detail-field">
          <span className="k">{sh.expenses}</span>
          <span className="v">{expenseCount}</span>
        </div>
      </section>
    </aside>
  );
}
