(() => {
  const form = document.querySelector("[data-waitlist-form]");
  const result = document.querySelector("[data-waitlist-result]");
  const refField = document.querySelector("[data-ref-field]");
  const url = new URL(window.location.href);
  const ref = url.searchParams.get("ref") || "";

  if (refField) refField.value = ref;

  const queueLabels = document.querySelectorAll("[data-waitlist-total]");

  const formatFounders = (total) => {
    const count = Number(total || 0);
    if (!count) return "Founders are joining the Cohort 01 queue now";
    return `${count} founder${count === 1 ? "" : "s"} already in the Cohort 01 queue`;
  };

  const updateQueueLabels = (total) => {
    queueLabels.forEach((label) => {
      label.textContent = formatFounders(total);
    });
  };

  if (queueLabels.length) {
    fetch("/api/waitlist")
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (payload && "total" in payload) updateQueueLabels(payload.total);
      })
      .catch(() => {});
  }

  const show = (html, tone = "") => {
    if (!result) return;
    result.className = `waitlist-result ${tone}`.trim();
    result.innerHTML = html;
    result.hidden = false;
  };

  const renderRewards = (rewards) =>
    rewards
      .map((reward) => `<li class="${reward.unlocked ? "is-unlocked" : ""}">${reward.referrals} referral${reward.referrals === 1 ? "" : "s"}: ${reward.label}</li>`)
      .join("");

  const renderStatus = (data) => {
    show(
      `<div class="waitlist-status-grid">
        <div><strong>#${data.position}</strong><span>Queue position</span></div>
        <div><strong>${data.referrals}</strong><span>Confirmed referrals</span></div>
        <div><strong>${data.total}</strong><span>Founders waiting</span></div>
      </div>
      <label class="share-link-label" for="referral-link">Your referral link</label>
      <div class="share-link-row">
        <input id="referral-link" readonly value="${data.referralLink}">
        <button class="button" type="button" data-copy-link>Copy</button>
      </div>
      <ul class="reward-list">${renderRewards(data.rewards || [])}</ul>`,
      "success"
    );

    const copyButton = result.querySelector("[data-copy-link]");
    const input = result.querySelector("#referral-link");
    copyButton?.addEventListener("click", async () => {
      input.select();
      try {
        await navigator.clipboard.writeText(input.value);
        copyButton.textContent = "Copied";
      } catch {
        document.execCommand("copy");
        copyButton.textContent = "Copied";
      }
    });
  };

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button[type='submit']");
    const data = Object.fromEntries(new FormData(form).entries());
    button.disabled = true;
    button.textContent = "Joining...";
    show("Saving your place...");

    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Something went wrong.");
      renderStatus(payload);
      form.reset();
      if (refField) refField.value = ref;
    } catch (error) {
      show(error.message || "Could not join right now. Try again.", "error");
    } finally {
      button.disabled = false;
      button.textContent = "Join the Cohort 01 waitlist";
    }
  });
})();
