import { useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, Upload } from "lucide-react";
import { api, Face, Logo, navigate, type Profile } from "./Portal";
import "./profile.css";

async function crop(file: File) {
  if (
    !["image/jpeg", "image/webp", "image/png"].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  )
    throw Error("Choose a JPG, PNG or WebP image up to 5 MB.");
  const image = await createImageBitmap(file).catch(() => {
    throw Error("Could not read this image.");
  });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#20242e";
    ctx.fillRect(0, 0, 256, 256);
    const { width, height } = image,
      side = Math.min(width, height);
    ctx.drawImage(
      image,
      (width - side) / 2,
      (height - side) / 2,
      side,
      side,
      0,
      0,
      256,
      256,
    );
    return canvas.toDataURL("image/jpeg", 0.84);
  } finally {
    image.close();
  }
}

export function ProfilePage({ user }: { user: Profile }) {
  const from = history.state?.profileFrom;
  const workspace = typeof from === "string" && /^[a-f0-9-]{36}$/.test(from);
  const [current, setCurrent] = useState(user),
    [name, setName] = useState(user.name),
    [color, setColor] = useState(user.color),
    [photo, setPhoto] = useState<string | null>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const hasPhoto = photo === undefined ? !!current.avatar : !!photo;
  const dirty =
    name.trim() !== current.name ||
    color !== current.color ||
    photo !== undefined;
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="portal profilePage">
      <div className="frame">
        <div className="top">
          <Logo />
          <button
            className="invite"
            onClick={() =>
              from !== undefined ? history.back() : navigate("dashboard")
            }
          >
            <ArrowLeft size={16} />
            {workspace
              ? "Back to workspace"
              : from === "interviews"
                ? "Back to interviews"
                : "Dashboard"}
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const profile = await api("profile", {
                name: name.trim(),
                color,
                photo,
              });
              setCurrent(profile);
              setName(profile.name);
              setPhoto(undefined);
              setSaved(true);
            });
          }}
        >
          <h1>My profile</h1>
          <p>Your name and photo appear in shared workspaces.</p>
          <fieldset disabled={busy}>
            <div className="photoRow">
              {photo ? (
                <img className="avatar" src={photo} alt="Photo preview" />
              ) : (
                <Face
                  name={name || "?"}
                  color={color}
                  avatar={hasPhoto ? current.avatar : null}
                />
              )}
              <div>
                <div className="actions">
                  <input
                    hidden
                    ref={file}
                    type="file"
                    accept="image/jpeg,image/webp,image/png"
                    aria-label="Profile photo"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) run(async () => setPhoto(await crop(f)));
                    }}
                  />
                  <button
                    type="button"
                    className="invite"
                    onClick={() => file.current?.click()}
                  >
                    <Upload size={15} />
                    {hasPhoto ? "Replace photo" : "Upload photo"}
                  </button>
                  {hasPhoto && (
                    <button
                      type="button"
                      onClick={() =>
                        setPhoto(current.avatar ? null : undefined)
                      }
                    >
                      Remove photo
                    </button>
                  )}
                </div>
                <p>JPG, PNG or WebP up to 5 MB. Cropped to a square.</p>
              </div>
            </div>
            <label>
              Display name
              <input
                required
                maxLength={24}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <p>Initials and cursor color</p>
            <div className="swatches">
              {Object.entries({
                Mint: "#66dec2",
                Blue: "#72aeff",
                Lavender: "#b49aff",
                Rose: "#ff91ae",
                Gold: "#ffc467",
                Cyan: "#55cde3",
              }).map(([label, c]) => (
                <button
                  type="button"
                  key={c}
                  aria-label={label}
                  aria-pressed={color === c}
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                />
              ))}
            </div>
            <div className="actions">
              <button className="green" disabled={!dirty || !name.trim()}>
                Save changes
              </button>
              <span role="status">
                {saved && !dirty ? "Changes saved" : busy ? "Working…" : ""}
              </span>
            </div>
          </fieldset>
          {error && (
            <p role="alert" className="bad">
              {error}
            </p>
          )}
          <section>
            <strong>Account</strong>
            <p>{current.email || current.name}</p>
            <div className="actions">
              {current.provider} sign-in{" "}
              {current.verified && (
                <span>
                  <CheckCircle2 size={15} /> Verified
                </span>
              )}
            </div>
            <div className="actions">
              <button
                type="button"
                className="invite"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api("logout", {});
                    navigate("");
                  })
                }
              >
                Sign out
              </button>
              <button
                type="button"
                className="bad"
                onClick={() => navigate("delete-account")}
              >
                Delete account
              </button>
            </div>
          </section>
        </form>
      </div>
    </div>
  );
}
