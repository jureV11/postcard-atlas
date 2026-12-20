"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { setPostcardAddress } from "@/app/(app)/address-actions";
import { AddressSelect, currentAddressId } from "@/components/AddressSelect";
import { CitySearch } from "@/components/CitySearch";
import { confetti } from "@/components/Confetti";
import { flagUrl } from "@/lib/flags";
import { MemberPicker } from "@/components/MemberPicker";
import { todayLocal } from "@/lib/dates";
import type { City } from "@/lib/geo";
import type { Address, MemberWithAvatar } from "@/lib/types";
import { LostDateField } from "@/components/LostDateField";
import { HandDeliveredField } from "@/components/HandDeliveredField";
import { PostedElsewhereField } from "@/components/PostedElsewhereField";
import { logPostcard, markLost, setHandDelivered, setPostedElsewhere } from "../actions";

// No photos here on purpose: the recipient photographs the card when it arrives.
export function NewPostcardForm({
  recipients,
  addresses,
  initialTo,
}: {
  recipients: MemberWithAvatar[];
  addresses: Address[];
  initialTo?: string; // picked already, e.g. from "you owe them a card"
}) {
  const router = useRouter();
  // Several recipients = one card each, same city (revealed together once all arrive).
  const [recipientIds, setRecipientIds] = useState<string[]>(
    initialTo ? [initialTo] : recipients.length === 1 ? [recipients[0].id] : [],
  );
  // Which address each card goes to: the recipient's current one unless changed (e.g. a card sent in the past).
  const [chosenAddress, setChosenAddress] = useState<Record<string, string>>({});
  const addressesOf = (memberId: string) => addresses.filter((a) => a.member_id === memberId);
  const addressFor = (memberId: string) => chosenAddress[memberId] ?? currentAddressId(addressesOf(memberId));
  const [from, setFrom] = useState<City | null>(null);
  const [sentOn, setSentOn] = useState("");
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [neverArrived, setNeverArrived] = useState(false); // logging an old card that got lost
  const [lostOn, setLostOn] = useState("");
  const [handDelivered, setHandDeliveredState] = useState(false);
  const [postedElsewhere, setPostedElsewhereState] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Set on the client so "today" is in the sender's timezone.
  const [today, setToday] = useState<string | undefined>(undefined);
  useEffect(() => {
    setToday(todayLocal());
    setSentOn(todayLocal());
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!recipientIds.length) return setError("Who is the postcard for?");
    if (!from) return setError("Pick the city you're sending it from.");
    if (!sentOn) return setError("When did you send it?");
    if (neverArrived && lostOn && lostOn < sentOn) return setError("You can't give up on it before it was sent.");

    const ids: string[] = [];
    for (const [i, recipientId] of recipientIds.entries()) {
      setStatus(recipientIds.length > 1 ? `Saving ${i + 1} of ${recipientIds.length}…` : "Saving…");
      const { id, error } = await logPostcard({ recipientId, from, sentOn, message, note });
      if (error || !id) {
        setStatus(null);
        const saved = ids.length ? ` (${ids.length} saved before this one)` : "";
        return setError((error ?? "Couldn't save the postcard") + saved);
      }
      ids.push(id);
      if (handDelivered) {
        const r = await setHandDelivered(id, true);
        if (r.error) {
          setStatus(null);
          return setError(`Saved, but couldn't mark it hand delivered: ${r.error} — you can do that by editing it.`);
        }
      }
      if (postedElsewhere) {
        const r = await setPostedElsewhere(id, true);
        if (r.error) {
          setStatus(null);
          return setError(`Saved, but couldn't mark it as sent from a different country: ${r.error} — you can do that by editing it.`);
        }
      }
      if (neverArrived) {
        const r = await markLost(id, lostOn || null);
        if (r.error) {
          setStatus(null);
          return setError(`Saved, but couldn't mark it as lost: ${r.error} — you can do that on the postcard.`);
        }
      }
      // New cards go to the recipient's current address automatically; only an older one needs saving.
      const addressId = addressFor(recipientId);
      if (addressId && addressId !== currentAddressId(addressesOf(recipientId))) {
        const r = await setPostcardAddress(id, addressId);
        if (r.error) {
          setStatus(null);
          return setError(`Saved, but couldn't set the address: ${r.error} — you can change it with Edit on the postcard.`);
        }
      }
    }
    // Celebrate: paper confetti plus the flag of where it was sent from (keeps going on the next page).
    if (!neverArrived) confetti({ flags: [flagUrl(from.countryCode)], flagCount: 10, paperCount: 70 });
    router.push(ids.length === 1 ? `/postcards/${ids[0]}` : "/postcards");
  }

  const busy = status !== null;

  return (
    <form onSubmit={submit} className="space-y-5">
      <section className="card space-y-5">
        <div>
          <p className="label">To</p>
          <MemberPicker members={recipients} multiple value={recipientIds} onChange={setRecipientIds} />
          <p className="hint">
            {recipientIds.length > 1
              ? `${recipientIds.length} cards — one each. They're revealed to everyone together, once they've all arrived.`
              : "Sending from here to several people? Pick them all."}
          </p>
        </div>
        {recipientIds.length > 0 && (
          <div className="space-y-3">
            {recipientIds.map((rid) => {
              const r = recipients.find((x) => x.id === rid);
              const own = addressesOf(rid);
              if (!r || own.length === 0) return null;
              return (
                <div key={rid}>
                  <label className="label" htmlFor={`addr-${rid}`}>
                    Sent to {recipientIds.length > 1 ? `${r.display_name}'s address` : "address"}
                  </label>
                  {own.length > 1 ? (
                    <AddressSelect
                      id={`addr-${rid}`}
                      addresses={own}
                      value={addressFor(rid)}
                      onChange={(id) => setChosenAddress((c) => ({ ...c, [rid]: id }))}
                    />
                  ) : (
                    <p className="text-sm text-ink-soft">{own[0].address_line}</p>
                  )}
                </div>
              );
            })}
            {recipientIds.some((rid) => addressesOf(rid).length > 1) && (
              <p className="hint !mt-1">Logging a card from before someone moved? Pick their old address.</p>
            )}
          </div>
        )}
        <div>
          <label className="label" htmlFor="fromCity">
            {postedElsewhere ? "Card is from" : "Sent from"}
          </label>
          <CitySearch id="fromCity" value={from} onChange={setFrom} placeholder="Which city are you in?" />
        </div>
        <div>
          <label className="label" htmlFor="sentOn">
            {handDelivered ? "Date written" : "Date sent"}
          </label>
          <input
            id="sentOn"
            type="date"
            className="input"
            value={sentOn}
            max={today}
            onChange={(e) => setSentOn(e.target.value)}
            required
          />
          <HandDeliveredField
            checked={handDelivered}
            onChange={(v) => {
              setHandDeliveredState(v);
              if (v) setNeverArrived(false); // handed over, so it can't be lost in the post
              if (v) setPostedElsewhereState(false); // or posted anywhere
            }}
          />
          {!handDelivered && <PostedElsewhereField checked={postedElsewhere} onChange={setPostedElsewhereState} />}
        </div>
      </section>

      <section className="card space-y-4">
        <div>
          <label className="label" htmlFor="message">
            Message <span className="font-normal text-ink-soft">(optional)</span>
          </label>
          <textarea
            id="message"
            className="input min-h-28"
            placeholder="Type out what you wrote on the card…"
            maxLength={4000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="note">
            Note <span className="font-normal text-ink-soft">(optional)</span>
          </label>
          <textarea
            id="note"
            className="input min-h-20"
            placeholder="e.g. Found it in a tiny shop by the harbour"
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <p className="hint !mt-2">
          Nobody else can see this card — or that it exists — until it arrives.
          {recipientIds.length > 1 && " The message goes on every card; you can edit each one afterwards."}
        </p>
      </section>

      <p className="text-center text-sm text-ink-soft">
        No photos needed — the recipient snaps the front and back when it lands in their mailbox.
      </p>

      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-dashed border-ink/20 px-4 py-3 text-sm">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={neverArrived}
          onChange={(e) => {
            setNeverArrived(e.target.checked);
            if (e.target.checked && !lostOn && today) setLostOn(today);
          }}
        />
        <span>
          <span className="font-medium">It never arrived</span> — log it as lost in the post.
          <span className="block text-xs text-ink-soft">
            For an older card that got lost. Everyone will see it on the map as lost (it&apos;s no longer a surprise).
          </span>
        </span>
      </label>
      {neverArrived && today && sentOn && (
        <div className="-mt-2 rounded-xl border border-dashed border-ink/20 px-4 py-3">
          <LostDateField value={lostOn} onChange={setLostOn} sentOn={sentOn} today={today} />
        </div>
      )}

      {error && <p className="error">{error}</p>}

      <button className="btn w-full" disabled={busy}>
        {status ?? (neverArrived ? "Log it as lost" : "Send it off")}
      </button>
    </form>
  );
}
