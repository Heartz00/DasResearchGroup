'use client';
import { startTransition, useActionState, useState } from 'react';
import Image from 'next/image';
import {
  saveContent,
  restoreContent,
  removeContent,
  restoreRemovedContent,
} from '@/app/admin/manage/actions';
import { hasPhoto, type ContentField } from '@/lib/admin/content-model';
import {
  findDuplicates,
  isInProgress,
  staleStatus,
  yearError,
  yearWarnings,
  type PublicationPeer,
} from '@/lib/admin/publication-checks';
export default function ContentEditor({
  area,
  item,
  title,
  fields,
  initial,
  modified,
  photos,
  photo,
  featured,
  single,
  canPublish,
  status,
  sourceMissing = false,
  sourceKey = '',
  peers = [],
}: {
  area: string;
  item: string;
  title: string;
  fields: ContentField[];
  initial: Record<string, string>;
  modified: string;
  photos: { id: number; name: string; url: string; alt: string }[];
  photo: number;
  featured: boolean;
  single: boolean;
  canPublish: boolean;
  status: string;
  sourceMissing?: boolean;
  sourceKey?: string;
  peers?: PublicationPeer[];
}) {
  const [state, action, pending] = useActionState(saveContent, {});
  const [values, setValues] = useState(initial);
  const [name, setName] = useState(title);
  const [selected, setSelected] = useState(photo);
  const [preview, setPreview] = useState(false);
  const set = (label: string, value: string) =>
    setValues({ ...values, [label]: value });
  const [justPublished, setJustPublished] = useState(false);
  const [visibility, setVisibility] = useState(
    ['draft', 'pending', 'publish'].includes(status) ? status : 'draft',
  );
  const [differentPaper, setDifferentPaper] = useState(false);
  const [yearConfirmed, setYearConfirmed] = useState(false);
  const draft = {
    title: name,
    year: values.Year || '',
    doi: values.DOI || '',
    link: values.Link || '',
    status: values.Status || '',
  };
  const checking = area === 'publications';
  const duplicates = checking ? findDuplicates(draft, peers) : [];
  const badYear = checking ? yearError(draft.year) : '';
  const yearIssues = checking ? yearWarnings(draft) : [];
  const reminder = checking ? staleStatus(draft) : '';
  const paperStatus = area === 'publications' ? values.Status || '' : '';
  const inProgress = ['Submitted', 'Under review', 'Accepted'].includes(
    paperStatus,
  );
  const missingCitation =
    paperStatus === 'Published'
      ? ['Journal', 'Year', 'Volume', 'Pages', 'DOI'].filter(
          (label) => !values[label]?.trim(),
        )
      : [];
  const markPublished = () => {
    setValues({
      ...values,
      Status: 'Published',
      Year: values.Year || String(new Date().getFullYear()),
      'Publication Type':
        values['Publication Type'] === 'Preprint'
          ? 'Research Article'
          : values['Publication Type'] || '',
    });
    setJustPublished(true);
  };
  return (
    <form
      className="content-editor"
      // Submitting through a handler keeps every typed value and choice when a
      // save is rejected; a form action would reset the uncontrolled fields.
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      }}
    >
      <input type="hidden" name="area" value={area} />
      <input type="hidden" name="item" value={item} />
      <input type="hidden" name="modified" value={modified} />
      <input type="hidden" name="sourceKey" value={sourceKey} />
      <div className="content-editor-main">
        {sourceMissing && (
          <p className="collection-note">
            Review this content before publishing its first saved version.
          </p>
        )}
        {inProgress && (
          <section className="editor-card status-callout" role="note">
            <h3>This paper is listed as “{paperStatus}”.</h3>
            <p>
              {reminder ? `${reminder} ` : 'Has it been published? '}
              Update this entry instead of adding a new one, so the citation is
              not listed twice.
            </p>
            <button
              type="button"
              className="button button-red"
              onClick={markPublished}
            >
              Mark as published
            </button>
          </section>
        )}
        {duplicates.length > 0 && (
          <section
            className="editor-card status-callout check-warning"
            role="alert"
          >
            <h3>
              {duplicates.some((d) => d.reason === 'doi')
                ? 'This paper is already listed.'
                : 'This may be a paper that is already listed.'}
            </h3>
            <ul className="duplicate-list">
              {duplicates.map((d) => (
                <li key={d.id}>
                  <strong>{d.title}</strong>
                  <span>
                    {[
                      d.year || 'Year not entered',
                      d.status || 'Status not set',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    {' · '}
                    {d.reason === 'doi' ? 'same DOI' : 'similar title'}
                  </span>
                  <a
                    href={`/admin/manage/publications?item=${d.id}`}
                    target="_blank"
                    rel="noopener"
                  >
                    Open this entry in a new tab
                  </a>
                </li>
              ))}
            </ul>
            <p>
              {draft.status === 'Published' &&
              duplicates.some((d) => isInProgress(d.status))
                ? 'If this is the published version of a paper listed as in progress, update that entry instead: open it and choose “Mark as published”. If you keep this one, remove the earlier entry afterwards so the paper is not listed twice.'
                : 'Update the existing entry instead of adding another, so the paper is not listed twice.'}
            </p>
            <label className="editor-check">
              <input
                type="checkbox"
                name="confirmDuplicate"
                checked={differentPaper}
                onChange={(event) => setDifferentPaper(event.target.checked)}
              />
              This is a different paper
            </label>
          </section>
        )}
        {(badYear || yearIssues.length > 0) && (
          <section
            className="editor-card status-callout check-warning"
            role="alert"
          >
            <h3>Check the year.</h3>
            <ul>
              {badYear && <li>{badYear}</li>}
              {yearIssues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
            {!badYear && (
              <label className="editor-check">
                <input
                  type="checkbox"
                  name="confirmYear"
                  checked={yearConfirmed}
                  onChange={(event) => setYearConfirmed(event.target.checked)}
                />
                The year is correct
              </label>
            )}
          </section>
        )}
        {(justPublished || missingCitation.length > 0) && (
          <section className="editor-card status-callout" role="status">
            <h3>
              {justPublished
                ? 'Marked as published. Finish the citation, then save.'
                : 'Finish the citation for this published paper.'}
            </h3>
            <ul>
              {missingCitation.map((label) => (
                <li key={label}>
                  Add the {label === 'DOI' ? 'DOI' : label.toLowerCase()}.
                </li>
              ))}
              {justPublished && (
                <li>
                  Change the publication URL from the preprint to the journal
                  article page.
                </li>
              )}
              {justPublished && (
                <li>Choose “Save changes” to update the website.</li>
              )}
            </ul>
          </section>
        )}
        <section className="editor-card">
          <h3>
            {area === 'profile'
              ? 'PI information'
              : area === 'people'
                ? 'Member information'
                : area === 'funding'
                  ? 'Funder information'
                  : 'Content information'}
          </h3>
          {!single && (
            <label>
              {area === 'people'
                ? 'Full name'
                : area === 'publications'
                  ? 'Publication title'
                  : area === 'updates'
                    ? 'Update title'
                    : area === 'funding'
                      ? 'Funder name'
                      : 'Name / title'}
              <input
                name="title"
                required
                maxLength={500}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
          )}
          {fields.map((field, index) => (
            <label key={field.label}>
              <span id={`content-field-${index}`}>
                {field.label === 'Link'
                  ? 'Publication URL'
                  : field.label === 'Role'
                    ? 'Position'
                    : field.label === 'Status'
                      ? area === 'people'
                        ? 'Current / alumni status'
                        : 'Publication status'
                      : field.label === 'People Header'
                        ? 'Team Header'
                        : field.label}
              </span>
              {field.options ? (
                <select
                  aria-labelledby={`content-field-${index}`}
                  name={field.label}
                  value={values[field.label] || ''}
                  onChange={(event) => set(field.label, event.target.value)}
                  required={
                    area === 'publications' &&
                    (field.label === 'Status' ||
                      (field.label === 'Publication Type' &&
                        !!initial['Publication Type']))
                  }
                >
                  <option value="">Choose…</option>
                  {values[field.label] &&
                    !field.options.includes(values[field.label]) && (
                      <option value={values[field.label]}>
                        {values[field.label]}
                      </option>
                    )}
                  {field.options.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
              ) : field.type === 'long' ? (
                <textarea
                  aria-labelledby={`content-field-${index}`}
                  name={field.label}
                  rows={
                    field.label === 'Biography' || field.label === 'Full Story'
                      ? 7
                      : 3
                  }
                  value={values[field.label] || ''}
                  onChange={(event) => set(field.label, event.target.value)}
                />
              ) : (
                <input
                  aria-labelledby={`content-field-${index}`}
                  name={field.label}
                  type={field.type || 'text'}
                  value={values[field.label] || ''}
                  min={field.type === 'number' ? 0 : undefined}
                  maxLength={
                    field.type === 'number' || field.type === 'date'
                      ? undefined
                      : 30000
                  }
                  onChange={(event) => set(field.label, event.target.value)}
                  required={area === 'profile' && field.label === 'Name'}
                />
              )}
              {field.help && (
                <span className="admin-field-help">{field.help}</span>
              )}
            </label>
          ))}
        </section>
      </div>
      <aside className="content-editor-aside">
        {hasPhoto(area) ? (
          <section className="editor-card">
            <h3>
              {area === 'people' || area === 'profile'
                ? 'Profile photo'
                : area === 'publications'
                  ? 'Graphical abstract'
                  : area === 'funding'
                    ? 'Funder logo'
                    : 'Photo'}
            </h3>
            {photos.find((p) => p.id === selected)?.url ? (
              <Image
                unoptimized
                width={320}
                height={240}
                src={photos.find((p) => p.id === selected)!.url}
                alt={
                  photos.find((p) => p.id === selected)!.alt || 'Selected photo'
                }
                className="editor-photo"
              />
            ) : (
              <div className="editor-photo-empty">No photo selected</div>
            )}
            <label>
              Choose a photo
              <select
                aria-label="Choose a photo"
                name="photo"
                value={selected}
                onChange={(event) => setSelected(Number(event.target.value))}
              >
                <option value={0}>No photo</option>
                {selected && !photos.some((p) => p.id === selected) && (
                  <option value={selected}>Keep current photo</option>
                )}
                {photos.map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Or upload a new photo
              <input
                type="file"
                aria-label="Upload a photo"
                name="upload"
                accept="image/jpeg,image/png,image/webp"
              />
            </label>
            <label>
              Describe the new photo
              <input
                aria-label="Describe the new photo"
                name="photoAlt"
                maxLength={2000}
              />
              <span className="admin-field-help">
                This description makes the image accessible. JPEG, PNG or WebP,
                under 3 MB.
              </span>
            </label>
          </section>
        ) : (
          <input type="hidden" name="photo" value={photo} />
        )}
        <section className="editor-card">
          <h3>Save & publish</h3>
          <label>
            Visibility
            <select
              name="status"
              aria-label="Visibility"
              value={visibility}
              onChange={(event) => setVisibility(event.target.value)}
            >
              <option value="draft">Draft — only visible to editors</option>
              <option value="pending">Send for review</option>
              {canPublish && (
                <option value="publish">
                  Published — visible on the website
                </option>
              )}
            </select>
          </label>
          {(area === 'updates' || area === 'publications') && (
            <label className="editor-check">
              <input
                type="checkbox"
                name="featured"
                defaultChecked={featured}
              />
              {area === 'publications'
                ? 'Highlight this publication'
                : 'Feature on the homepage'}
            </label>
          )}
          {area === 'publications' && (
            <p className="admin-help">
              The homepage Selected Publications section uses the four curated
              Science/JACS papers. Highlighting other papers emphasizes them in
              the full publication list.
            </p>
          )}
          <p className="admin-field-help">
            Published changes refresh automatically. Existing source records are
            retained.
          </p>
          <button
            type="button"
            className="button button-dark"
            onClick={() => setPreview(!preview)}
          >
            {preview ? 'Close content preview' : 'Preview content'}
          </button>
          <button
            className="button button-red"
            disabled={pending || status === 'future'}
          >
            {pending ? 'Saving…' : 'Save changes'}
          </button>
          {((duplicates.length > 0 && !differentPaper) ||
            badYear ||
            (yearIssues.length > 0 && !yearConfirmed)) && (
            <p className="admin-field-help">
              Review the{' '}
              {duplicates.length > 0 && !differentPaper
                ? 'possible duplicate'
                : 'year'}{' '}
              warning above before saving.
            </p>
          )}
          {status === 'future' && (
            <p role="alert">
              This item is scheduled. Its publication schedule needs review
              before editing here.
            </p>
          )}
          {state.error && (
            <p role="alert" className="admin-error">
              {state.error}
            </p>
          )}
        </section>
      </aside>
      {preview && (
        <section
          className="editor-card content-preview"
          aria-label="Content preview"
        >
          <p className="eyebrow">
            Content preview — website styling may differ
          </p>
          <h3>{single ? values.Name || title : name}</h3>
          {fields
            .filter((f) => values[f.label])
            .map((f) => (
              <div key={f.label}>
                <strong>{f.label}</strong>
                <p style={{ whiteSpace: 'pre-wrap' }}>{values[f.label]}</p>
              </div>
            ))}
        </section>
      )}
    </form>
  );
}

export function VersionHistory({
  area,
  item,
  modified,
  versions,
}: {
  area: string;
  item: string;
  modified: string;
  versions: { id: number; date: string; summary: string }[];
}) {
  const [state, action, pending] = useActionState(restoreContent, {});
  return (
    <section className="editor-card">
      <h3>Version history</h3>
      <p className="admin-field-help">
        Review a saved version before restoring its text. Your current photo and
        visibility stay the same.
      </p>
      {versions.map((version) => (
        <details key={version.id}>
          <summary>{version.date || 'Saved version'}</summary>
          <p style={{ whiteSpace: 'pre-wrap' }}>
            {version.summary || 'Saved content'}
          </p>
          <form action={action}>
            <input type="hidden" name="area" value={area} />
            <input type="hidden" name="item" value={item} />
            <input type="hidden" name="modified" value={modified} />
            <input type="hidden" name="revision" value={version.id} />
            <button className="button button-dark" disabled={pending}>
              {pending ? 'Restoring…' : 'Restore this version'}
            </button>
          </form>
        </details>
      ))}
      {!versions.length && <p>No previous versions are available yet.</p>}
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
    </section>
  );
}

/** Two-step removal, so a publication is never removed by a single click. */
export function RemovePublication({
  item,
  modified,
  sourceKey,
  removed,
}: {
  item: string;
  modified: string;
  sourceKey: string;
  removed: boolean;
}) {
  const [state, action, pending] = useActionState(removeContent, {});
  const [confirming, setConfirming] = useState(false);
  if (removed)
    return (
      <section className="editor-card remove-card">
        <h3>Removed from the website</h3>
        <p>
          This publication is hidden from the website. Restore it to show it
          again.
        </p>
        <RestoreRemoved area="publications" item={item} />
      </section>
    );
  return (
    <section className="editor-card remove-card">
      <h3>Remove this publication</h3>
      <p>
        Use this for an entry added by mistake or a duplicate. It disappears
        from the website and can be restored later from <strong>Removed</strong>{' '}
        in the publications list.
      </p>
      <p className="admin-field-help">
        Was this paper under review and is now published? Don&apos;t remove it —
        use <strong>Mark as published</strong> at the top of this page and save,
        so its citation stays in one place.
      </p>
      {!confirming ? (
        <button
          type="button"
          className="button button-outline-danger"
          onClick={() => setConfirming(true)}
        >
          Remove from website…
        </button>
      ) : (
        <form action={action} className="remove-confirm">
          <input type="hidden" name="area" value="publications" />
          <input type="hidden" name="item" value={item} />
          <input type="hidden" name="modified" value={modified} />
          <input type="hidden" name="sourceKey" value={sourceKey} />
          <p role="alert">
            Remove this publication from the website? You can restore it later.
          </p>
          <button className="button button-danger" disabled={pending}>
            {pending ? 'Removing…' : 'Yes, remove it'}
          </button>
          <button
            type="button"
            className="button button-dark"
            disabled={pending}
            onClick={() => setConfirming(false)}
          >
            Cancel
          </button>
        </form>
      )}
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
    </section>
  );
}

export function RestoreRemoved({ area, item }: { area: string; item: string }) {
  const [state, action, pending] = useActionState(restoreRemovedContent, {});
  return (
    <form action={action} className="restore-form">
      <input type="hidden" name="area" value={area} />
      <input type="hidden" name="item" value={item} />
      <button className="button button-dark" disabled={pending}>
        {pending ? 'Restoring…' : 'Restore'}
      </button>
      {state.error && (
        <p role="alert" className="admin-error">
          {state.error}
        </p>
      )}
    </form>
  );
}
