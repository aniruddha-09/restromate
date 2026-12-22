"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { Problem, useAttempt } from "@/components/form";
import { Icon } from "@/components/icon";
import { Screen } from "@/components/screen";
import { accounts, type StaffMember } from "@/data/accounts";
import { roleDetails, roleNames, roles, type Role } from "@/domain/access";
import { countOf } from "@/domain/describe";
import { useAccount, useMember } from "./account-provider";

const REFRESH = 10_000;

export function StaffScreen() {
  const [staff, setStaff] = useState<StaffMember[] | null>(null);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    const mine = ++request.current;
    try {
      const list = await accounts.staff();
      if (mine !== request.current) return;
      setStaff(list);
      setFailed(false);
    } catch {
      if (mine === request.current) setFailed(true);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load);
    const timer = setInterval(load, REFRESH);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  const waiting = staff?.filter((m) => m.role === null) ?? [];
  const working = staff?.filter((m) => m.role !== null) ?? [];
  return (
    <Screen
      title="Staff"
      subtitle={staff ? `${countOf(working.length, "person", "people")}${waiting.length ? `, ${waiting.length} waiting` : ""}` : "Loading"}
    >
      {() => (
        <div className="mx-auto grid max-w-6xl items-start gap-8 px-4 pt-6 pb-28 sm:px-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div>
            {failed && <Problem text="The staff list could not be updated. Trying again." />}
            <p aria-live="polite" className="sr-only">
              {waiting.length > 0 && `${countOf(waiting.length, "person", "people")} waiting for approval`}
            </p>
            {waiting.length > 0 && (
              <section className="mb-8 bg-turmeric p-4">
                <h2 className="mb-3 flex items-center gap-2 text-3xl font-bold"><Icon name="bell" />Waiting for you</h2>
                <People list={waiting} onChange={load} />
              </section>
            )}
            <h2 className="mb-3 text-3xl font-bold">Your team</h2>
            {staff ? <People list={working} onChange={load} /> : <div className="h-20 animate-pulse bg-paper shadow-ticket" />}
          </div>
          <JoinCode />
        </div>
      )}
    </Screen>
  );
}

function People({ list, onChange }: { list: StaffMember[]; onChange: () => Promise<void> }) {
  const me = useMember();
  const [editing, setEditing] = useState<StaffMember | null>(null);
  return (
    <>
      <ul className="bg-paper px-4 shadow-ticket">
        {list.map((person) => (
          <li key={person.userId} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-dashed border-perforation py-3 last:border-0">
            <div className="min-w-40 flex-1">
              <strong className="block text-2xl leading-tight [overflow-wrap:anywhere]">
                {person.name}{person.userId === me.userId && " (you)"}
              </strong>
              <span className="[overflow-wrap:anywhere]">{person.email}</span>
            </div>
            {person.role && <span className="text-2xl font-semibold">{roleNames[person.role]}</span>}
            <Button
              look={person.role ? "outline" : "primary"}
              aria-label={`${person.role ? "Change" : "Choose role for"} ${person.name}`}
              onClick={() => setEditing(person)}
            >
              {person.role ? "Change" : "Choose role"}
            </Button>
          </li>
        ))}
      </ul>
      {editing && <EditPerson person={editing} onClose={() => setEditing(null)} onChange={onChange} />}
    </>
  );
}

function EditPerson({ person, onClose, onChange }: { person: StaffMember; onClose: () => void; onChange: () => Promise<void> }) {
  const me = useMember();
  const { refresh } = useAccount();
  const { busy, problem, attempt } = useAttempt();
  const [role, setRole] = useState<Role | null>(person.role);
  const [removing, setRemoving] = useState(false);
  const isMe = person.userId === me.userId;

  const save = (work: () => Promise<void>) =>
    attempt(async () => {
      await work();
      onClose();
      // Changing yourself can take this very screen away.
      await (isMe ? refresh() : onChange());
    });

  if (removing) {
    return (
      <Dialog title={person.role ? `Remove ${person.name}?` : `Turn down ${person.name}?`} onClose={onClose}>
        <p className="mb-5">
          {isMe ? "You will lose access to this restaurant straight away." : "They will lose access within a minute. They can ask to join again with the restaurant code."}
        </p>
        <Problem text={problem} />
        <div className="grid grid-cols-2 gap-3">
          <Button size="large" onClick={() => setRemoving(false)}>Go back</Button>
          <Button look="danger" size="large" disabled={busy} onClick={() => save(() => accounts.remove(person.userId))}>
            {person.role ? "Remove" : "Turn down"}
          </Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={`What does ${person.name} do?`} onClose={onClose}>
      <p className="mb-4 [overflow-wrap:anywhere]">{person.email}</p>
      <fieldset className="mb-5 flex flex-col gap-2">
        <legend className="sr-only">Role</legend>
        {roles.map((r) => (
          <label key={r} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-control border-2 border-line px-4 py-2 has-checked:border-ink has-checked:bg-steel-light has-focus-visible:outline-3 has-focus-visible:outline-offset-3">
            <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="size-6 shrink-0 accent-ink" />
            <span>
              <strong className="block text-2xl leading-tight">{roleNames[r]}</strong>
              {roleDetails[r]}
            </span>
          </label>
        ))}
      </fieldset>
      <Problem text={problem} />
      <div className="flex flex-col gap-3">
        <Button
          look="primary"
          size="large"
          disabled={busy || role === null || role === person.role}
          onClick={() => role && save(() => accounts.setRole(person.userId, role))}
        >
          {person.role ? "Save role" : "Approve"}
        </Button>
        <Button size="large" onClick={() => setRemoving(true)}>{person.role ? "Remove from staff" : "Turn down"}</Button>
      </div>
    </Dialog>
  );
}

function JoinCode() {
  const { joinCode } = useMember();
  const { refresh } = useAccount();
  const { busy, problem, attempt } = useAttempt();
  const [asking, setAsking] = useState(false);
  return (
    <section className="bg-paper p-5 shadow-ticket">
      <h2 className="text-2xl font-bold">Restaurant code</h2>
      <p className="my-2 text-[2.5rem] leading-tight font-bold tracking-wide">{joinCode?.slice(0, 4)} {joinCode?.slice(4)}</p>
      <p className="mb-4">New staff create an account, choose &ldquo;Join a team&rdquo; and enter this code. Nobody gets in until you approve them.</p>
      <Button className="w-full" onClick={() => setAsking(true)}>Replace the code</Button>
      {asking && (
        <Dialog title="Replace the code?" onClose={() => setAsking(false)}>
          <p className="mb-5">The old code stops working. People who already joined are not affected.</p>
          <Problem text={problem} />
          <Button
            look="primary"
            size="large"
            className="w-full"
            disabled={busy}
            onClick={() =>
              attempt(async () => {
                await accounts.replaceJoinCode();
                await refresh();
                setAsking(false);
              })
            }
          >
            Replace the code
          </Button>
        </Dialog>
      )}
    </section>
  );
}
