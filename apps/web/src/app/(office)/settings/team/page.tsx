import type { Metadata } from "next";
import {
  inviteMember,
  removeConfigRow,
  revokeInvite,
  saveTeamProfile,
  updateMember,
} from "@/app/actions/settings";
import {
  NO_CONTACT_NOTE,
  START_FROM_COPY,
  assignableRoles,
  canContactCustomers,
  canMakeJobs,
  endAtOf,
  homeMapStatus,
  requiresFinishPhoto,
  requiresFinishedChecklist,
  roleLabel,
  seesAllJobs,
  seesInvoices,
  teamOrder,
  teamRoleLine,
} from "@leakbook/core";
import { ColorPicker, ContactSwitch, MemberSwitch, RolePopUp } from "@/components/team-controls";
import { StartFromForm } from "@/components/start-from";
import { loadStarts } from "@/server/member-start";
import { TechDot } from "@/components/tech-dot";
import { TechPhotoPicker } from "@/components/tech-photo-picker";
import { CompleteJobForm, JobVisibilityForm } from "@/components/job-visibility";
import {
  CopyLink,
  SField,
  SettingsFields,
  SettingsForm,
  SettingsSection,
  STextArea,
} from "@/components/settings-forms";
import {
  SettingsAddRow,
  SettingsListPage,
  SheetDanger,
  SheetRow,
} from "@/components/settings-list";
import { Grouped } from "@/components/ui";
import { OWNER_ONLY, getOffice } from "@/lib/auth";
import { RoleChoice } from "@/components/role-choice";
import { Banner } from "@/components/doc-ui";
import { getCompany, getTeam, listConfig, signedAssetUrls, type TeamMember } from "@/lib/data";
import { siteOrigin } from "@/lib/origin";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Team · Sundeck Pro" };

interface Profile {
  id: string;
  user_id: string | null;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  emergency_name: string | null;
  emergency_phone: string | null;
  notes: string | null;
}

/**
 * A person's profile (owner, 2026-10-20): their name, phone, email, address, emergency contact
 * and notes. Owners and admins only.
 */
function ProfileFields({
  profile,
  user,
  name,
  email,
}: {
  profile?: Profile;
  user?: string;
  name?: string;
  email?: string | null;
}) {
  const p = profile?.id ?? user ?? "new";
  return (
    <SettingsForm action={saveTeamProfile} full submit={profile ? "Save" : "Save Profile"}>
      {profile ? <input type="hidden" name="id" value={profile.id} /> : null}
      {!profile && user ? <input type="hidden" name="user" value={user} /> : null}
      <SettingsFields labelWidth="5.5rem">
        <SField
          label="Name"
          name="name"
          id={`profile-name-${p}`}
          defaultValue={profile?.name ?? name}
          required
        />
        <SField
          label="Phone"
          name="phone"
          id={`profile-phone-${p}`}
          type="tel"
          autoComplete="off"
          defaultValue={profile?.phone ?? ""}
        />
        <SField
          label="Email"
          name="email"
          id={`profile-email-${p}`}
          type="email"
          autoComplete="off"
          defaultValue={profile?.email ?? email ?? ""}
        />
        <SField
          label="Address"
          name="address"
          id={`profile-address-${p}`}
          autoComplete="off"
          defaultValue={profile?.address ?? ""}
        />
      </SettingsFields>
      <p className="mt-5 mb-1.5 px-4 text-[0.8125rem] text-text-muted uppercase">
        Emergency contact
      </p>
      <SettingsFields labelWidth="5.5rem">
        <SField
          label="Name"
          name="emergency_name"
          id={`profile-emergency-name-${p}`}
          autoComplete="off"
          defaultValue={profile?.emergency_name ?? ""}
        />
        <SField
          label="Phone"
          name="emergency_phone"
          id={`profile-emergency-phone-${p}`}
          type="tel"
          autoComplete="off"
          defaultValue={profile?.emergency_phone ?? ""}
        />
      </SettingsFields>
      <SettingsFields>
        <STextArea
          label="Notes"
          name="notes"
          id={`profile-notes-${p}`}
          rows={3}
          maxLength={4000}
          defaultValue={profile?.notes ?? ""}
        />
      </SettingsFields>
    </SettingsForm>
  );
}

interface Invite {
  id: string;
  email: string;
  role: string;
  token: string;
  expires_at: string;
}

export default async function TeamSettingsPage() {
  const office = await getOffice();
  const supabase = await createClient();
  const [team, { data: invites }, origin, company, profiles, starts] = await Promise.all([
    getTeam(office),
    supabase
      .from("invite")
      .select("id, email, role, token, expires_at")
      .eq("company_id", office.company.id)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }),
    siteOrigin(),
    getCompany(office),
    listConfig<Profile>(office, "team_profile"),
    // Where each person's day starts (owners and admins see everyone's).
    loadStarts(supabase, office.company.id, { userId: office.user.id, manager: true }),
  ]);
  const startOf = new Map(starts.map((s) => [s.user_id, s]));
  // Tech photos, once the database has them (migration 20261022006200).
  const photosReady = "second_for" in company;
  const photoUrls = await signedAssetUrls(
    team.map((m) => m.photo_path).filter((p): p is string => !!p),
  );
  const profileOf = new Map(profiles.filter((p) => p.user_id).map((p) => [p.user_id!, p]));
  const others = profiles.filter((p) => !p.user_id).sort((a, b) => a.name.localeCompare(b.name));
  const open = (invites ?? []) as Invite[];

  // Owners give any role; admins invite techs and turn people off and on (owner, 2026-10-18).
  const myRole = office.isOwner ? "owner" : "admin";
  const roles = assignableRoles(myRole);

  const order = teamOrder(team);
  /** Whether you may turn this person off and on (not yourself; an owner only by an owner). */
  const canSwitch = (m: TeamMember) =>
    m.user_id !== office.user.id && (m.role !== "owner" || office.isOwner);
  const memberRow = (m: TeamMember) => {
    const profile = profileOf.get(m.user_id);
    const name = profile?.name ?? m.name;
    return (
      <SheetRow
        key={m.membership_id}
        testId="member"
        title={name}
        // One control at the row's end: the switch (owner, 2026-11-23). The row opens the profile.
        chevron={false}
        hint="Opens their profile"
        label={
          <span className="flex items-center gap-2.5">
            <TechDot color={m.color} />
            <span className="min-w-0 break-words">
              {name}
              {m.user_id === office.user.id ? (
                <span className="text-text-muted"> (you)</span>
              ) : null}
            </span>
          </span>
        }
        // Owners set the role right here, with a pop-up (owner, 2026-11-23); everyone else reads
        // it. A tech without Text and Call Customers says so.
        {...(office.isOwner
          ? {
              under: (
                <span className="block pl-5">
                  <RolePopUp
                    id={m.membership_id}
                    name={name}
                    role={m.role}
                    note={
                      canContactCustomers(m.role, m.can_contact_customers)
                        ? undefined
                        : NO_CONTACT_NOTE
                    }
                  />
                </span>
              ),
            }
          : {
              detail: <span className="pl-5">{teamRoleLine(m.role, m.can_contact_customers)}</span>,
            })}
        accessory={
          <MemberSwitch
            id={m.membership_id}
            name={name}
            role={m.role}
            active={m.status === "active"}
            disabled={!canSwitch(m)}
          />
        }
      >
        <div className="space-y-6">
          <ProfileFields profile={profile} user={m.user_id} name={m.name} email={m.email} />
          <StartFromForm
            id={m.membership_id}
            user={m.user_id}
            submit={START_FROM_COPY.save}
            startFrom={startOf.get(m.user_id)?.start_from === "home" ? "home" : "shop"}
            endAt={endAtOf(startOf.get(m.user_id) ?? { start_from: "shop" })}
            homeAddress={startOf.get(m.user_id)?.home_address ?? ""}
            missing={homeMapStatus(startOf.get(m.user_id)) === "missing"}
          />
          <SettingsForm action={updateMember} submit="Save Role" full>
            <input type="hidden" name="id" value={m.membership_id} />
            <input type="hidden" name="status" value={m.status} />
            <div className="px-4">
              <RoleChoice
                roles={roles}
                initial={m.role === "owner" || m.role === "admin" ? m.role : "tech"}
                id={`role-${m.membership_id}`}
              />
            </div>
          </SettingsForm>
          {m.role === "tech" ? (
            <ContactSwitch id={m.membership_id} name={name} on={m.can_contact_customers} />
          ) : null}
          {photosReady ? (
            <TechPhotoPicker
              memberId={m.membership_id}
              url={m.photo_path ? (photoUrls.get(m.photo_path) ?? null) : null}
              name={name}
              color={m.color}
            />
          ) : null}
          <ColorPicker id={m.membership_id} name={name} color={m.color} />
          <ul className="grouped">
            <li>
              <MemberSwitch
                id={m.membership_id}
                name={name}
                role={m.role}
                active={m.status === "active"}
                disabled={!canSwitch(m)}
                row
              />
            </li>
          </ul>
          {m.role === "owner" && !office.isOwner ? <Banner tone="info">{OWNER_ONLY}</Banner> : null}
          {profile ? <RemoveProfile id={profile.id} /> : null}
        </div>
      </SheetRow>
    );
  };

  return (
    <SettingsListPage
      title="Team"
      add={{
        label: "Invite Someone",
        // Under the open invites, where the new one appears (owner, 2026-10-16).
        inList: true,
        form: (
          <SettingsForm action={inviteMember} submit="Send Invite" full>
            <SettingsFields labelWidth="4.5rem" labelInside>
              <SField label="Email" name="email" type="email" autoComplete="off" required />
            </SettingsFields>
            <div className="mt-4 px-4">
              <RoleChoice roles={roles} initial="tech" id="invite-role" />
            </div>
          </SettingsForm>
        ),
      }}
    >
      {/* One list (owner, 2026-10-20): the active people A to Z, then those turned off, the
          most recently turned off first. Each row opens the person's profile. */}
      <Grouped title="Active">{order.active.map(memberRow)}</Grouped>
      {order.off.length ? <Grouped title="Turned off">{order.off.map(memberRow)}</Grouped> : null}

      <Grouped
        title="Open invites"
        footer={open.length ? "The link works once and expires in 14 days." : "No open invites."}
      >
        {open.map((i) => (
          <SheetRow
            key={i.id}
            testId="invite"
            title={i.email}
            label={<span className="break-all">{i.email}</span>}
            value={roleLabel(i.role)}
          >
            <div className="space-y-2">
              <CopyLink url={`${origin}/invite/${i.token}`} />
              <p className="text-[0.9375rem] text-text-muted">
                The link works once and expires in 14 days.
              </p>
            </div>
            {i.role !== "tech" && !office.isOwner ? null : (
              <SheetDanger>
                <SettingsForm
                  action={revokeInvite}
                  submit="Revoke Invite"
                  danger
                  full
                  confirm="Revoke this invite? The link will stop working."
                >
                  <input type="hidden" name="id" value={i.id} />
                </SettingsForm>
              </SheetDanger>
            )}
          </SheetRow>
        ))}
        <SettingsAddRow label="Invite Someone" />
      </Grouped>

      <Grouped title="Without the app" footer="Only owners and admins see these.">
        {others.map((p) => (
          <SheetRow
            key={p.id}
            testId="profile"
            title={p.name}
            label={p.name}
            detail={[p.phone, "No app"].filter(Boolean).join(" · ")}
          >
            <ProfileFields profile={p} />
            <RemoveProfile id={p.id} />
          </SheetRow>
        ))}
        <SheetRow title="Add Person" label={<span className="text-link">Add Person</span>}>
          <p className="mb-4 px-4 text-[0.9375rem] text-text-muted">
            For someone who works for you without using the app. Invite them above to give them the
            app.
          </p>
          <ProfileFields />
        </SheetRow>
      </Grouped>

      <SettingsSection title="What techs can do">
        {/* A shop security setting: owners only (owner, 2026-10-18). */}
        {office.isOwner ? (
          <JobVisibilityForm
            seesAll={seesAllJobs("tech", company.settings)}
            makesJobs={canMakeJobs("tech", company.settings)}
            invoices={seesInvoices("tech", company.settings)}
          />
        ) : (
          <div className="space-y-2 px-4">
            <p>
              Techs see{" "}
              {seesAllJobs("tech", company.settings) ? "every job" : "only their own jobs"},{" "}
              {canMakeJobs("tech", company.settings) ? "can" : "can’t"} make new jobs, and{" "}
              {seesInvoices("tech", company.settings) ? "can" : "can’t"} see invoices.
            </p>
            <Banner tone="info">{OWNER_ONLY}</Banner>
          </div>
        )}
      </SettingsSection>

      <SettingsSection title="Completing a job">
        {office.isManager ? (
          <CompleteJobForm
            checklist={requiresFinishedChecklist(company.settings)}
            photo={requiresFinishPhoto(company.settings)}
          />
        ) : null}
      </SettingsSection>
    </SettingsListPage>
  );
}

function RemoveProfile({ id }: { id: string }) {
  return (
    <SheetDanger>
      <SettingsForm
        action={removeConfigRow}
        submit="Delete Profile"
        danger
        full
        confirm="Delete this profile? Their account and jobs stay."
      >
        <input type="hidden" name="table" value="team_profile" />
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="path" value="/settings/team" />
      </SettingsForm>
    </SheetDanger>
  );
}
