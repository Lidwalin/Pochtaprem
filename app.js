"use strict";

const byId = id => document.getElementById(id);
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
let inputMethod;

function setInputMethod(method) {
  if (inputMethod === method) return;
  inputMethod = method;
  document.body.toggleAttribute("data-pointer-input", method === "pointer");
}

document.addEventListener("pointerdown", () => setInputMethod("pointer"), { capture: true, passive: true });
document.addEventListener("wheel", () => setInputMethod("pointer"), { passive: true });
document.addEventListener("keydown", () => setInputMethod("keyboard"), { capture: true });

const revealObserver = "IntersectionObserver" in window
  ? new IntersectionObserver((entries, observer) => {
    for (const { target, intersectionRatio } of entries) {
      if (intersectionRatio < .22) continue;
      observer.unobserve(target);
      if (inputMethod === "keyboard" || motionPreference.matches) continue;
      target.classList.add("motion-reveal");
    }
  }, { threshold: .22 })
  : null;
const cities = ["Санкт-Петербург", "Москва", "Казань", "Нижний Новгород", "Екатеринбург", "Новосибирск"];
const plans = {
  city: { name: "Мой город", fee: 7900, rate: 12, cap: 6000, limit: 2, count: 2, price: 480, scope: "Одно направление, один участник" },
  family: { name: "Два города", fee: 11900, rate: 15, cap: 7000, limit: 3, count: 2, price: 480, scope: "В обе стороны, до двух участников" },
  business: { name: "Бизнес-маршрут", fee: 99000, rate: 7, cap: 3500, limit: 40, count: 80, price: 500, scope: "Одно направление для компании" }
};
const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const rub = kopecks => number.format(kopecks / 100) + " ₽";
const storage = {
  read(key, fallback) {
    try { return JSON.parse(localStorage.getItem("my-route:" + key)) ?? fallback; }
    catch { return fallback; }
  },
  write(key, value) {
    try { localStorage.setItem("my-route:" + key, JSON.stringify(value)); }
    catch { /* The demo can continue in memory. */ }
  }
};
const visitor = storage.read("visitor", globalThis.crypto?.randomUUID?.() ?? String(Date.now()));
const variant = storage.read("variant", Math.random() < .5 ? "a" : "b");
const params = new URLSearchParams(location.search);
const shownVariant = params.get("variant") === "a" || params.get("variant") === "b" ? params.get("variant") : variant;
const source = ["search", "social", "business", "qr"].includes(params.get("utm_source")) ? params.get("utm_source") : "direct";
const events = storage.read("events", []);
let account = storage.read("account", null);
let offer = null;
let signup = null;
storage.write("visitor", visitor);
storage.write("variant", variant);

function track(event, selection, extra = {}) {
  const entry = {
    event, visitor, variant: shownVariant, source,
    ...(selection && { route: routeName(selection), plan: selection.key, audience: selection.key === "business" ? "business" : "personal" }),
    ...extra
  };
  if (events.some(previous => JSON.stringify(previous) === JSON.stringify(entry))) return;
  events.push(entry);
  storage.write("events", events);
}

function selection() {
  return { origin: byId("origin").value, destination: byId("destination").value, key: byId("plan").value };
}

function routeName(route) {
  return route.origin + (route.key === "family" ? " ↔ " : " → ") + route.destination;
}

function available(route) {
  const forward = route.origin === cities[0] && route.destination === cities[1];
  const reverse = route.origin === cities[1] && route.destination === cities[0];
  return forward || (route.key === "family" && reverse);
}

function setPlan(key, reset = true) {
  const plan = plans[key];
  byId("plan").value = key;
  byId("reverse-field").hidden = byId("reverse").disabled = key !== "family";
  byId("threshold-field").hidden = byId("threshold").disabled = key !== "business";
  byId("count-label").querySelector("span").textContent = key === "family" ? "Посылок туда" : "Посылок за месяц";
  if (reset) {
    byId("count").value = plan.count;
    byId("price").value = plan.price;
  }
  byId("calc-hint").textContent = key === "business"
    ? "40 — пример порога. Укажите порог компании и цену типовой посылки."
    : "Цена посылки условная. Укажите свою стоимость.";
  updateRoute();
  invalidateOffer();
}

function updateRoute(animate = false) {
  const route = selection();
  byId("calc-route").textContent = routeName(route);
  for (const point of ["origin", "destination"]) {
    const city = byId("scene-" + point);
    if (city.textContent === route[point]) continue;
    city.textContent = route[point];
    if (animate && inputMethod === "pointer" && !motionPreference.matches) {
      city.getAnimations().forEach(animation => animation.cancel());
      city.animate(
        [{ opacity: .58 }, { opacity: 1 }],
        { duration: 180, easing: "cubic-bezier(.23, 1, .32, 1)" }
      );
    }
  }
  const same = route.origin === route.destination;
  byId("route-error").hidden = !same;
  byId("route-error").textContent = same ? "Выберите разные города." : "";
  return route;
}

function syncSignup(route = null, waitlist = false) {
  signup = route ? { route, waitlist } : null;
  byId("signup-title").textContent = waitlist ? "Узнайте, когда откроется маршрут" : "Попробуйте подписку на своём маршруте";
  byId("signup-copy").textContent = waitlist ? "Сохраните интерес к этому направлению." : "Сохраните выбранный маршрут и тариф. Предзапись бесплатна.";
  byId("signup-offer").textContent = route
    ? routeName(route) + (waitlist ? "" : " · " + plans[route.key].name + " · " + rub(plans[route.key].fee) + " в месяц")
    : "Сначала рассчитайте выгоду для своего маршрута.";
  byId("signup-button").disabled = !signup;
  byId("consent").checked = false;
  byId("signup-status").classList.remove("motion-feedback");
  byId("signup-status").textContent = "";
}

function invalidateOffer() {
  offer = null;
  syncSignup();
  const result = byId("result");
  if (!byId("result-prompt")) {
    const previousHeading = result.querySelector("h3");
    if (previousHeading) revealObserver?.unobserve(previousHeading);
    result.replaceChildren(byId("result-placeholder").content.cloneNode(true));
  }
}

function calculate() {
  renderCalculation();
  const result = byId("result");
  if (inputMethod === "pointer" && !motionPreference.matches && !byId("result-prompt")) {
    revealObserver?.observe(result.querySelector("h3"));
  }
}

function renderCalculation() {
  const route = updateRoute();
  invalidateOffer();
  const result = byId("result");
  if (route.origin === route.destination) {
    result.innerHTML = "<h3>Выберите разные города</h3><p>Укажите город отправления и город назначения.</p>";
    return;
  }
  track("route_selected", route, { available: available(route) });
  if (!available(route)) {
    result.innerHTML = '<h3>Маршрут пока недоступен</h3><p>Выберите другое направление или оставьте заявку на уведомление об открытии.</p><div class="actions"><a class="button" href="#pilot" data-signup>Уведомить о запуске</a><a class="button secondary" href="#route-form">Изменить маршрут</a></div>';
    return;
  }
  if (!byId("calc-form").reportValidity()) return;
  if (byId("kind").value !== "parcel") {
    result.innerHTML = "<h3>Для этого вида скидка недоступна</h3><p>Для расчёта выберите внутреннюю посылку с онлайн-оформлением.</p>";
    return;
  }
  const plan = plans[route.key];
  const count = byId("count").valueAsNumber + (route.key === "family" ? byId("reverse").valueAsNumber : 0);
  const price = Math.round(byId("price").valueAsNumber * 100);
  const threshold = route.key === "business" ? byId("threshold").valueAsNumber : 0;
  const onSale = Math.min(plan.limit, Math.max(0, count - threshold));
  const perParcel = Math.min(plan.cap, Math.round(price * plan.rate / 100));
  const discount = onSale * perParcel;
  const full = count * price;
  const total = full + plan.fee - discount;
  const saving = discount - plan.fee;
  const breakEven = perParcel > 0 ? Math.ceil(plan.fee / perParcel) : Infinity;
  const title = saving > 0 ? rub(saving) + " экономии за месяц" : saving < 0 ? rub(-saving) + " доплаты за месяц" : "Расходы одинаковые";
  offer = { route, price, threshold, perParcel };
  result.innerHTML = `
    <p class="route-name">${plan.name} · ${rub(plan.fee)} в месяц</p>
    <h3 class="${saving > 0 ? "saving" : ""}">${title}</h3>
    <dl><div><dt>Без подписки</dt><dd>${rub(full)}</dd></div><div><dt>С подпиской</dt><dd>${rub(total)}</dd></div>
    <div><dt>Посылок со скидкой</dt><dd>${onSale} из ${count}</dd></div><div><dt>Скидка за посылку</dt><dd>${rub(perParcel)}</dd></div></dl>
    <p>${breakEven <= plan.limit ? "Окупаемость от " + (breakEven + threshold) + " посылок за месяц." : "При этой цене абонплата превышает максимальную скидку."}</p>
    <div class="actions"><a class="button" href="#pilot" data-signup>Записаться в пилот</a><button type="button" class="secondary" data-open-demo>Открыть кабинет</button></div>`;
  track("calculation_completed", route, { count, profitable: saving > 0 });
  track("offer_viewed", route);
}

function download(filename, contents, type) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", contents], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderAccount() {
  const node = byId("account");
  if (!account) {
    node.innerHTML = offer
      ? `<p><strong>${routeName(offer.route)}</strong> · ${plans[offer.route.key].name}</p><p>Абонплата — ${rub(plans[offer.route.key].fee)} за месяц. Для демонстрации оплата имитируется.</p><div><button type="button" data-account="activate">Имитировать оплату</button></div>`
      : '<p>Выберите маршрут и рассчитайте предложение, чтобы открыть условия подключения.</p><div><a class="button" href="#calculator" data-close-demo>К калькулятору</a></div>';
    return;
  }
  const plan = plans[account.route.key];
  const business = account.route.key === "business";
  const sent = account.history.length;
  const used = Math.min(plan.limit, Math.max(0, sent - account.threshold));
  const status = { active: "Подписка активна", paused: "Следующий период на паузе", cancelled: "Продление отключено" }[account.status];
  const date = new Intl.DateTimeFormat("ru-RU", { dateStyle: "long" }).format(new Date(account.end));
  const totalDiscount = account.history.reduce((sum, item) => sum + item.discount, 0);
  const history = account.history.slice(-10).reverse().map(item => `<li>№ ${item.id} · ${item.worker} · ${item.discount ? "скидка " + rub(item.discount) : "по обычной цене"}</li>`).join("");
  node.innerHTML = `
    <h3>${status}</h3><p>${routeName(account.route)} · ${plan.name}</p><p>Доступ до ${date}.</p>
    <dl><div><dt>Осталось скидок</dt><dd>${plan.limit - used} из ${plan.limit}</dd></div><div><dt>Использовано скидок</dt><dd>${rub(totalDiscount)}</dd></div></dl>
    ${business ? `<section><h3>Панель администратора</h3><p>Порог компании: ${account.threshold}. Отправлено: ${sent}.</p>
      <label>Сотрудник для отправления<select id="operator"><option>Демо-администратор</option><option>Демо-оператор</option></select></label>
      <p>Демосчёт: оплачен · ${rub(plan.fee)}</p>
      <div class="actions"><button type="button" class="secondary" data-account="invoice">Скачать демосчёт</button><button type="button" class="secondary" data-account="report">Скачать отчёт CSV</button></div></section>` : ""}
    <section><h3>Отправления</h3>
      <div class="actions"><button type="button" data-account="send">Оформить демопосылку</button>
      ${business && sent < account.threshold ? '<button type="button" class="secondary" data-account="reach">Заполнить до порога</button>' : ""}</div>
      ${history ? "<ul>" + history + "</ul>" : "<p>Отправлений пока нет.</p>"}</section>
    <div class="actions">
      ${account.status === "active" ? '<button type="button" class="secondary" data-account="pause">Пауза на следующий месяц</button>' : '<button type="button" class="secondary" data-account="resume">Включить продление</button>'}
      ${account.status !== "cancelled" ? '<button type="button" class="secondary" data-account="cancel">Отключить продление</button>' : '<button type="button" class="secondary" data-account="reset">Начать новый демосценарий</button>'}
    </div>`;
}

function addShipment(worker) {
  const id = account.history.length + 1;
  const plan = plans[account.route.key];
  const discount = id > account.threshold && id <= account.threshold + plan.limit ? account.perParcel : 0;
  account.history.push({ id, worker, discount });
}

function accountAction(action) {
  if (action === "activate" && !account && offer) {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const lastDay = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate();
    end.setDate(Math.min(now.getDate(), lastDay));
    account = { ...offer, status: "active", end: end.toISOString(), history: [] };
  } else if (account) {
    const plan = plans[account.route.key];
    const worker = byId("operator")?.value ?? "Демо-отправитель";
    if (action === "send") addShipment(worker);
    if (action === "reach") {
      if (account.threshold > 1000) {
        byId("account").querySelector("section p").textContent = "Для демонстрации заполнения задайте порог до 1000 отправлений.";
        return;
      }
      while (account.history.length < account.threshold) addShipment(worker);
    }
    if (action === "pause") account.status = "paused";
    if (action === "resume") account.status = "active";
    if (action === "cancel") account.status = "cancelled";
    if (action === "reset" && account.status === "cancelled") account = null;
    if (action === "invoice") {
      download("demo-invoice.txt", "Демонстрационный счёт № 001\n" + plan.name + "\n" + routeName(account.route) + "\n" + rub(plan.fee) + "\nСтатус: оплачен в деморежиме", "text/plain;charset=utf-8");
      return;
    }
    if (action === "report") {
      const rows = account.history.map(item => [item.id, item.worker, (account.price / 100).toFixed(2), (item.discount / 100).toFixed(2), ((account.price - item.discount) / 100).toFixed(2)].join(";"));
      download("demo-shipments.csv", ["Отправление;Сотрудник;Обычная стоимость;Скидка;Итого", ...rows].join("\r\n"), "text/csv;charset=utf-8");
      return;
    }
  }
  storage.write("account", account);
  renderAccount();
  const sameAction = byId("account").querySelector(`[data-account="${action}"]`);
  const focus = sameAction ?? byId("account").querySelector("h3");
  if (focus) {
    if (focus.matches("h3")) focus.tabIndex = -1;
    focus.focus();
  }
}

for (const id of ["origin", "destination"]) {
  byId(id).replaceChildren(...cities.map(city => new Option(city)));
  byId(id).addEventListener("change", () => { updateRoute(true); invalidateOffer(); });
}
byId("destination").value = cities[1];
if (shownVariant === "b") document.querySelector("h1").innerHTML = "Узнайте, сколько <em>сэкономите</em> на регулярных посылках";
byId("plan-cards").innerHTML = Object.entries(plans).map(([key, plan]) => `
  <article class="plan">
  <img class="plan-art" src="assets/plan-${key}-route.webp" width="800" height="${key === "business" ? 533 : 450}" alt="" loading="lazy" decoding="async">
  <div class="plan-heading"><h3>${plan.name}</h3><p class="price">${rub(plan.fee)} <small>в месяц</small></p></div>
  <ul><li>${plan.scope}</li><li>${plan.rate}%, до ${rub(plan.cap)} на посылку</li><li>До ${plan.limit} посылок${key === "business" ? " сверх порога" : " со скидкой"}</li></ul>
  <button type="button" class="secondary" data-plan="${key}">Рассчитать выгоду</button></article>`).join("");
setPlan(source === "business" ? "business" : "city");
track("landing_view", null, { variant: shownVariant });

document.querySelectorAll(".plan-art, .how li, .business-art").forEach(element => revealObserver?.observe(element));

byId("route-form").addEventListener("submit", event => {
  event.preventDefault();
  calculate();
  if (selection().origin !== selection().destination) byId("calculator").scrollIntoView();
});
byId("calc-form").addEventListener("submit", event => {
  event.preventDefault();
  calculate();
  byId("result").querySelector("h3").scrollIntoView({ block: "nearest" });
});
byId("calc-form").addEventListener("input", event => {
  if (event.target.id === "plan") setPlan(event.target.value);
  else invalidateOffer();
});
byId("signup-form").addEventListener("submit", event => {
  event.preventDefault();
  if (!signup) return;
  track(signup.waitlist ? "route_waitlist_submitted" : "signup_submitted", signup.route, { consent: true });
  byId("signup-status").classList.toggle("motion-feedback", inputMethod === "pointer");
  byId("signup-status").textContent = signup.waitlist ? "Запрос на уведомление сохранён на этом устройстве." : "Заявка сохранена на этом устройстве.";
  byId("signup-button").disabled = true;
});
document.addEventListener("click", event => {
  const action = event.target.closest("[data-business], [data-plan], [data-signup], [data-open-demo], [data-close-demo], [data-account]");
  if (!action) return;
  if (action.hasAttribute("data-business") || action.dataset.plan) {
    setPlan(action.dataset.plan ?? "business");
    calculate();
    byId("calculator").scrollIntoView();
  }
  if (action.hasAttribute("data-signup")) {
    const route = selection();
    syncSignup(route, !available(route));
    if (signup && !signup.waitlist) track("signup_started", route, { variant: shownVariant });
  }
  if (action.hasAttribute("data-open-demo")) {
    renderAccount();
    const dialog = byId("demo-dialog");
    dialog.classList.toggle("motion-feedback", event.detail > 0);
    dialog.showModal();
  }
  if (action.hasAttribute("data-close-demo")) byId("demo-dialog").close();
  if (action.dataset.account) accountAction(action.dataset.account);
});
