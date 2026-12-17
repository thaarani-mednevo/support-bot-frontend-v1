import { useEffect, useState } from "react";
import { portalUid, post } from "./api.js";

// Temporary: the portal can pass ?role=patient&uid=123 in the iframe URL for a logged-in user.
// The browser can change these values, so they are not proof of who the person is.
const params = new URLSearchParams(window.location.search);

export default function TicketForm({ ui, options, supportEmail, onStep, onDone, onCancel }) {
  const [step, setStep] = useState("category");
  const [data, setData] = useState({
    category: "",
    portal_user_id: portalUid(),
    name: "",
    contact: "",
    issue: "",
  });
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    onStep?.();
  }, [step]);

  const set = (key, value) => setData((d) => ({ ...d, [key]: value }));
  const choose = (key, value, next) => {
    set(key, value);
    setStep(next);
  };
  const label = (list, value) => list.find((o) => o.value === value)?.label;
  const field = (key) => ({ name: key, value: data[key], onChange: (e) => set(key, e.target.value), required: true });

  function review(e) {
    e.preventDefault();
    const needsContact = !data.portal_user_id;
    if (!data.issue.trim() || (needsContact && (!data.name.trim() || !data.contact.trim()))) {
      setError(ui.ticket_missing ?? "Please fill in all the fields.");
      return;
    }
    setError("");
    setStep("review");
  }

  async function submit() {
    setSending(true);
    setError("");
    try {
      const res = await post("ticket", data);
      onDone(res.ticket_id, res.emergency);
    } catch (err) {
      setError(err.message);
      setSending(false);
    }
  }

  const cancel = <button type="button" onClick={onCancel}>{ui.cancel}</button>;

  const choices = (title, list, onPick) => (
    <div className="ticket">
      <strong>{title}</strong>
      <div className="chips">
        {list.map((o) => (
          <button type="button" key={o.value} className="chip" onClick={() => onPick(o.value)}>{o.label}</button>
        ))}
      </div>
      <div className="row">{cancel}</div>
    </div>
  );



  if (step === "category") {
    return choices(ui.ticket_category ?? "What do you need help with?", options.categories,
      (v) => choose("category", v, supportEmail ? "method" : "form"));
  }

  if (step === "method") {
    const methods = [
      { value: "form", label: ui.ticket_here ?? "Raise a ticket here" },
      { value: "email", label: ui.ticket_email ?? "Email us" },
    ];
    return choices(ui.ticket_method ?? "How would you like to contact us?", methods, setStep);
  }

  if (step === "email") {
    return (
      <div className="ticket">
        <strong>{ui.ticket_email ?? "Email us"}</strong>
        <a href={`mailto:${supportEmail}`}>{supportEmail}</a>
        <span>{ui.ticket_email_hint ?? "Please include your name, your registered email or phone, and what went wrong."}</span>
        <div className="row">
          <button type="button" onClick={() => setStep("form")}>{ui.ticket_here ?? "Raise a ticket here"}</button>
          {cancel}
        </div>
      </div>
    );
  }

  if (step === "review") {
    return (
      <div className="ticket">
        <strong>{ui.ticket_review ?? "Please check before sending"}</strong>
        <span className="summary">
          {label(options.categories, data.category)}
          {!data.portal_user_id && `\n${data.name} · ${data.contact}`}
          {"\n"}{data.issue}
        </span>
        {error && <span className="error" role="alert">{error}</span>}
        <div className="row">
          <button type="button" className="primary" disabled={sending} onClick={submit}>
            {sending ? ui.sending : ui.submit}
          </button>
          <button type="button" disabled={sending} onClick={() => setStep("form")}>{ui.ticket_edit ?? "Edit"}</button>
          {cancel}
        </div>
      </div>
    );
  }

  return (
    <form className="ticket" onSubmit={review}>
      <strong>{ui.ticket_title}</strong>
      {!data.portal_user_id && (
        <>
          <input {...field("name")} placeholder={ui.name} maxLength={100} />
          <input {...field("contact")} placeholder={ui.contact} maxLength={150} />
        </>
      )}
      <textarea {...field("issue")} placeholder={ui.issue} maxLength={2000} rows={3} />
      {error && <span className="error" role="alert">{error}</span>}
      <div className="row">
        <button className="primary">{ui.ticket_next ?? "Next"}</button>
        {cancel}
      </div>
    </form>
  );
}