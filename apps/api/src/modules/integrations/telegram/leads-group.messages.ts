import type { Language, LeadSource, OrgType } from '@edu/contracts';

/**
 * What the leads group is told about someone who wants EduWay, from either way
 * in: the advert form (`/apply`, a CRM lead) or the website's sign-up form
 * (`/register`, a registration request). Each message opens with where it came
 * from, so the team knows at a glance which it is. The site is named too (the
 * owner's request of 2026-11-28): test and production may post with the same
 * bot, and a test sign-up must not pass for a customer.
 *
 * Plain text, never Markdown: the words are a stranger's from a public form,
 * and one stray `_` or `*` makes Telegram refuse the whole message.
 */

export const ORG_LABEL: Record<OrgType, string> = { private_school: 'Private school', course_center: 'Course centre' };

const ADVERT_LABEL: Record<LeadSource, string> = {
  instagram: 'Instagram advert',
  facebook: 'Facebook advert',
  telegram: 'Telegram advert',
  other: 'Advert',
};

const LANGUAGE_LABEL: Record<Language, string> = { uz: 'Uzbek', ru: 'Russian', en: 'English' };

function at(site: string, path: string): string {
  return site ? ` · ${site}${path}` : '';
}

export function newLeadMessage(
  lead: { orgType: OrgType; name: string; position: string; phone: string; message: string },
  campaign: { name: string; source: LeadSource } | null,
  site: string,
): string {
  const source = campaign
    ? `${ADVERT_LABEL[campaign.source]} "${campaign.name}"`
    : 'Advert form, no campaign in the link';
  return (
    `New lead\n` +
    `Source: ${source}${at(site, '/apply')}\n` +
    `Type: ${ORG_LABEL[lead.orgType]}\n` +
    `Name: ${lead.name}\n` +
    `Position: ${lead.position}\n` +
    `Phone: ${lead.phone}\n` +
    `\n${lead.message}`
  );
}

export function newRegistrationMessage(
  request: {
    orgType: OrgType;
    orgName: string;
    fullName: string;
    position: string | null;
    phone: string;
    language: Language | null;
  },
  site: string,
): string {
  return (
    `New registration\n` +
    `Source: Website sign-up form${at(site, '/register')}\n` +
    `Type: ${ORG_LABEL[request.orgType]}\n` +
    `Organization: ${request.orgName}\n` +
    `Name: ${request.fullName}\n` +
    (request.position ? `Position: ${request.position}\n` : '') +
    `Phone: ${request.phone}\n` +
    (request.language ? `Language: ${LANGUAGE_LABEL[request.language]}\n` : '') +
    `\nWaiting for approval on the dashboard's Registrations tab.`
  );
}
