"use client";

import Image from "next/image";
import { useActionState, useEffect, useState } from "react";
import { socialEventImageMaxBytes, socialEventImageTypes, socialEventImageUrl, type StaffSocialEvent } from "@/lib/data/social-events";
import { saveSocialEvent } from "./actions";

const fields = [
  { name: "title", label: "Event title", type: "text", maxLength: 120, required: true },
  { name: "event_date", label: "Event date", type: "date", required: true },
  { name: "start_time", label: "Start time (Pacific, optional)", type: "time" },
  { name: "location", label: "Location", type: "text", maxLength: 160, required: true },
  { name: "registration_url", label: "Registration link (optional)", type: "url", maxLength: 2048 },
] as const;

const inputClass = "mt-1 block w-full rounded-lg border border-pbk-line bg-pbk-background px-3 py-2 text-white";

export function SocialEventForm({ id, event }: { id: string; event?: StaffSocialEvent }) {
  const [newImage, setNewImage] = useState<{ file: File; url: string } | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [imageAlt, setImageAlt] = useState(event?.image_alt ?? "");
  const [imageError, setImageError] = useState("");
  const [error, action, pending] = useActionState((previous: string, form: FormData) => {
    if (newImage) form.set("image", newImage.file);
    if (removeImage) form.set("remove_image", "1");
    return saveSocialEvent(previous, form);
  }, "");

  useEffect(() => {
    if (newImage) return () => URL.revokeObjectURL(newImage.url);
  }, [newImage]);

  const imageUrl = newImage?.url ?? (event?.image_path && !removeImage ? socialEventImageUrl(id, true) : null);

  function chooseImage(file: File | undefined) {
    if (!file) return;
    if (!Object.hasOwn(socialEventImageTypes, file.type) || file.size === 0 || file.size > socialEventImageMaxBytes) {
      setImageError("Choose a non-empty JPG, PNG, or WebP image up to 3 MB.");
      return;
    }
    setImageError("");
    setRemoveImage(false);
    setNewImage({ file, url: URL.createObjectURL(file) });
  }
  const [values, setValues] = useState({
    title: event?.title ?? "", event_date: event?.event_date ?? "", start_time: event?.start_time?.slice(0, 5) ?? "",
    location: event?.location ?? "", registration_url: event?.registration_url ?? "", description: event?.description ?? "",
  });
  const published = event?.status === "published";

  return (
    <form action={action} className="rounded-2xl border border-pbk-line bg-pbk-panel p-5 sm:p-6">
      <h2 className="text-xl font-bold">{event ? "Edit social event" : "New social event"}</h2>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="revision" value={event?.updated_at ?? ""} />
      <fieldset disabled={pending} className="mt-5 grid gap-4 sm:grid-cols-2">
        {fields.map(({ name, label, type, ...limits }) => (
          <label key={name} className={`text-sm font-semibold ${type === "date" || type === "time" ? "" : "sm:col-span-2"}`}>
            {label}
            <input name={name} type={type} {...limits} className={inputClass} value={values[name]}
              onChange={(change) => setValues({ ...values, [name]: change.currentTarget.value })} />
          </label>
        ))}
        <label className="text-sm font-semibold sm:col-span-2">
          Event details (optional)
          <textarea name="description" rows={4} maxLength={2000} className={inputClass} value={values.description}
            onChange={(change) => setValues({ ...values, description: change.currentTarget.value })} />
        </label>
        <div className="space-y-3 sm:col-span-2">
          <label className="block text-sm font-semibold">
            Event image (optional)
            <input type="file" accept={Object.keys(socialEventImageTypes).join(",")}
              aria-describedby="social-event-image-help" className={inputClass}
              onChange={(change) => {
                chooseImage(change.currentTarget.files?.[0]);
                change.currentTarget.value = "";
              }} />
          </label>
          <p id="social-event-image-help" className="text-sm text-pbk-muted">JPG, PNG, or WebP, up to 3 MB.</p>
          {imageError && <p role="alert" className="text-sm text-red-200">{imageError}</p>}
          {imageUrl && (
            <>
              <Image unoptimized src={imageUrl} alt={imageAlt || "Event image preview"}
                width={320} height={240} className="h-auto max-h-60 w-auto max-w-full rounded-lg object-contain" />
              {newImage && <p className="break-all text-sm text-pbk-muted">{newImage.file.name}</p>}
              <label className="block text-sm font-semibold">
                Image description for screen readers (optional)
                <input name="image_alt" maxLength={200} className={inputClass} value={imageAlt}
                  onChange={(change) => setImageAlt(change.currentTarget.value)} />
              </label>
              <button type="button" className="text-sm font-semibold text-pbk-blue-light hover:underline"
                onClick={() => {
                  setImageError("");
                  if (newImage) {
                    setNewImage(null);
                    setImageAlt(event?.image_alt ?? "");
                  } else {
                    setRemoveImage(true);
                  }
                }}>
                {newImage ? "Clear selected image" : "Remove image"}
              </button>
            </>
          )}
          {removeImage && (
            <p className="text-sm text-pbk-muted">
              Image will be removed when you save.{" "}
              <button type="button" className="font-semibold text-pbk-blue-light hover:underline" onClick={() => setRemoveImage(false)}>
                Undo
              </button>
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-3 sm:col-span-2">
          <button type="submit" name="intent" value="draft" className="rounded-lg border border-pbk-line px-4 py-2 font-semibold hover:bg-pbk-sidebar disabled:opacity-60">
            {published ? "Unpublish and save as draft" : "Save Draft"}
          </button>
          <button type="submit" name="intent" value="published" className="rounded-lg bg-pbk-gold px-4 py-2 font-bold text-pbk-ink hover:bg-pbk-gold-hover disabled:opacity-60">
            {published ? "Update Published Event" : "Publish Event"}
          </button>
        </div>
      </fieldset>
      {pending && <p role="status" className="mt-4 text-sm text-pbk-muted">Saving event…</p>}
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-950 p-3 text-sm text-red-200">{error}</p>}
    </form>
  );
}
