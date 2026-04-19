/* ============================================================
   Reyes López · Psicóloga — Web de reservas
   ------------------------------------------------------------
   Configuración: reemplaza los Payment Links de Stripe por los
   tuyos (Dashboard → Payment Links). El flujo funciona igual
   sin Stripe: muestra una pantalla de confirmación simulada.
   ============================================================ */

const CONFIG = {
  // Zona horaria del negocio (solo informativa en el resumen)
  timezone: "Europe/Madrid",
  // Días laborables: 1 = Lunes ... 5 = Viernes (6 = Sábado, 0 = Domingo)
  workingDays: [1, 2, 3, 4, 5],
  // Franjas horarias disponibles (formato HH:MM)
  workingSlots: [
    "09:00", "10:00", "11:00", "12:00", "13:00",
    "16:00", "17:00", "18:00", "19:00"
  ],
  // Se pueden reservar como mínimo X horas por adelantado
  minHoursAhead: 24,
  // Se puede reservar como máximo X días en el futuro
  maxDaysAhead: 60,
  // URL base de Stripe Payment Link. Si se deja vacío, se simula el pago.
  // Crea un Payment Link por servicio en Stripe y pega aquí su URL.
  // Puedes usar el objeto por-servicio más abajo para enlaces distintos.
  stripePaymentLinks: {
    // "consulta-valoracion": "https://buy.stripe.com/test_XXXXXX",
    // "individual":          "https://buy.stripe.com/test_XXXXXX",
    // "familiar":            "https://buy.stripe.com/test_XXXXXX",
    // "geriatrica":          "https://buy.stripe.com/test_XXXXXX",
    // "estimulacion":        "https://buy.stripe.com/test_XXXXXX",
    // "mindfulness-ninos":   "https://buy.stripe.com/test_XXXXXX"
  }
};

const SERVICES = [
  {
    id: "consulta-valoracion",
    icon: "★",
    title: "Primera consulta de valoración",
    description: "Primera sesión para conocernos, entender qué te trae a consulta y diseñar un plan personalizado.",
    duration: 75,
    price: 60,
    highlight: true
  },
  {
    id: "individual",
    icon: "♡",
    title: "Sesión individual (adultos)",
    description: "Terapia cognitivo-conductual para ansiedad, estado de ánimo, estrés, duelo o desarrollo personal.",
    duration: 60,
    price: 55
  },
  {
    id: "familiar",
    icon: "⌘",
    title: "Sesión familiar / pareja",
    description: "Intervención familiar o de pareja con enfoque integrador y herramientas de comunicación.",
    duration: 75,
    price: 75
  },
  {
    id: "geriatrica",
    icon: "☼",
    title: "Atención psicológica geriátrica",
    description: "Apoyo a personas mayores y a sus familias: aislamiento, deterioro cognitivo, alteraciones de conducta.",
    duration: 60,
    price: 55
  },
  {
    id: "estimulacion",
    icon: "✦",
    title: "Estimulación cognitiva",
    description: "Sesiones individuales de estimulación cognitiva para prevenir y ralentizar el deterioro.",
    duration: 45,
    price: 45
  },
  {
    id: "mindfulness-ninos",
    icon: "☁",
    title: "Yoga y mindfulness niños",
    description: "Talleres para niños de 3 a 7 años. Inteligencia emocional, atención y bienestar.",
    duration: 45,
    price: 35
  }
];

// ============================================================
// Estado
// ============================================================
const state = {
  service: null,
  modality: "presencial",
  date: null,        // Date
  slot: null,        // "HH:MM"
  viewYear: null,    // mes visible en calendario
  viewMonth: null,
  bookedSlots: loadBooked() // Map<"yyyy-mm-dd", Set<"HH:MM">>
};

function loadBooked() {
  try {
    const raw = localStorage.getItem("rl_booked");
    if (!raw) return {};
    const obj = JSON.parse(raw);
    Object.keys(obj).forEach(k => { obj[k] = new Set(obj[k]); });
    return obj;
  } catch { return {}; }
}

function saveBooked() {
  const serial = {};
  Object.keys(state.bookedSlots).forEach(k => { serial[k] = Array.from(state.bookedSlots[k]); });
  localStorage.setItem("rl_booked", JSON.stringify(serial));
}

// ============================================================
// Utilidades
// ============================================================
const MONTHS_ES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];

const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const euro = n => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(n);

function formatLongDate(d) {
  return d.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function isDayBookable(d) {
  const now = new Date();
  const min = new Date(now.getTime() + CONFIG.minHoursAhead * 60 * 60 * 1000);
  const max = new Date();
  max.setDate(max.getDate() + CONFIG.maxDaysAhead);
  if (d < new Date(min.getFullYear(), min.getMonth(), min.getDate())) return false;
  if (d > max) return false;
  if (!CONFIG.workingDays.includes(d.getDay())) return false;
  // Día sin slots libres
  return getAvailableSlots(d).length > 0;
}

function getAvailableSlots(d) {
  const key = ymd(d);
  const booked = state.bookedSlots[key] || new Set();
  const now = new Date();
  return CONFIG.workingSlots.filter(s => {
    if (booked.has(s)) return false;
    // Si es hoy, descarta franjas que ya pasaron + mínimo por adelantado
    const [h, m] = s.split(":").map(Number);
    const slotDate = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);
    const min = new Date(now.getTime() + CONFIG.minHoursAhead * 60 * 60 * 1000);
    return slotDate >= min;
  });
}

// ============================================================
// Renderizado inicial
// ============================================================
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("year").textContent = new Date().getFullYear();
  renderServices();
  renderSessionOptions();
  bindNavigation();
  bindModality();
  initCalendar();
});

// --- Sección "Servicios" -------------------------------------
function renderServices() {
  const grid = document.getElementById("services-grid");
  grid.innerHTML = SERVICES.map(s => `
    <article class="service-card">
      <div class="service-icon" aria-hidden="true">${s.icon}</div>
      <h3>${s.title}</h3>
      <p class="muted">${s.description}</p>
      <div class="service-meta">
        <span class="duration">${s.duration} min</span>
        <span class="price">${euro(s.price)}</span>
      </div>
    </article>
  `).join("");
}

// --- Paso 1: opciones de sesión -------------------------------
function renderSessionOptions() {
  const wrap = document.getElementById("session-options");
  wrap.innerHTML = SERVICES.map(s => `
    <div class="session-option" data-service="${s.id}">
      <strong>${s.title}</strong>
      <span class="so-meta">${s.duration} min · ${s.description.split(".")[0]}.</span>
      <span class="so-price">${euro(s.price)}</span>
    </div>
  `).join("");

  wrap.querySelectorAll(".session-option").forEach(el => {
    el.addEventListener("click", () => {
      wrap.querySelectorAll(".session-option").forEach(x => x.classList.remove("selected"));
      el.classList.add("selected");
      state.service = SERVICES.find(s => s.id === el.dataset.service);
    });
  });
}

function bindModality() {
  document.querySelectorAll('input[name="modality"]').forEach(r => {
    r.addEventListener("change", e => { state.modality = e.target.value; });
  });
}

// --- Navegación entre pasos ----------------------------------
function bindNavigation() {
  document.querySelectorAll("[data-next]").forEach(btn => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.next;
      if (target === "2" && !state.service) {
        alert("Por favor, selecciona un tipo de sesión.");
        return;
      }
      if (target === "3" && (!state.date || !state.slot)) {
        alert("Por favor, elige una fecha y una hora.");
        return;
      }
      goToStep(target);
      if (target === "3") renderSummary();
    });
  });
  document.querySelectorAll("[data-prev]").forEach(btn => {
    btn.addEventListener("click", () => goToStep(btn.dataset.prev));
  });

  document.getElementById("checkout-btn").addEventListener("click", handleCheckout);
}

function goToStep(step) {
  document.querySelectorAll(".step-panel").forEach(p => p.classList.add("hidden"));
  const panel = document.querySelector(`.step-panel[data-panel="${step}"]`);
  if (panel) panel.classList.remove("hidden");
  document.querySelectorAll(".step").forEach(s => {
    const n = Number(s.dataset.step);
    s.classList.remove("active", "done");
    if (String(n) === step) s.classList.add("active");
    else if (n < Number(step)) s.classList.add("done");
  });
  // Scroll suave al bloque de reserva
  const booking = document.querySelector(".booking");
  if (booking) booking.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ============================================================
// Calendario
// ============================================================
function initCalendar() {
  const now = new Date();
  state.viewYear = now.getFullYear();
  state.viewMonth = now.getMonth();
  renderCalendar();

  document.getElementById("cal-prev").addEventListener("click", () => {
    state.viewMonth--;
    if (state.viewMonth < 0) { state.viewMonth = 11; state.viewYear--; }
    renderCalendar();
  });
  document.getElementById("cal-next").addEventListener("click", () => {
    state.viewMonth++;
    if (state.viewMonth > 11) { state.viewMonth = 0; state.viewYear++; }
    renderCalendar();
  });
}

function renderCalendar() {
  const title = document.getElementById("cal-title");
  title.textContent = `${MONTHS_ES[state.viewMonth]} ${state.viewYear}`;

  const days = document.getElementById("cal-days");
  days.innerHTML = "";

  const first = new Date(state.viewYear, state.viewMonth, 1);
  // Semana empieza en Lunes (getDay: 0=Dom ... 6=Sáb)
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(state.viewYear, state.viewMonth + 1, 0).getDate();
  const today = new Date();

  for (let i = 0; i < offset; i++) {
    const spacer = document.createElement("div");
    spacer.className = "cal-day empty";
    days.appendChild(spacer);
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(state.viewYear, state.viewMonth, d);
    const btn = document.createElement("div");
    btn.className = "cal-day";
    btn.textContent = d;

    if (sameDay(date, today)) btn.classList.add("today");

    if (!isDayBookable(date)) {
      btn.classList.add("disabled");
    } else {
      btn.addEventListener("click", () => selectDay(date, btn));
    }

    if (state.date && sameDay(date, state.date)) btn.classList.add("selected");
    days.appendChild(btn);
  }
}

function selectDay(date, el) {
  state.date = date;
  state.slot = null;
  document.getElementById("to-step-3").disabled = true;
  document.querySelectorAll(".cal-day").forEach(n => n.classList.remove("selected"));
  el.classList.add("selected");
  document.getElementById("slot-date").textContent = "· " + formatLongDate(date);
  renderSlots();
}

function renderSlots() {
  const grid = document.getElementById("slot-grid");
  const slots = getAvailableSlots(state.date);
  if (slots.length === 0) {
    grid.innerHTML = `<p class="muted">No quedan huecos disponibles este día. Prueba con otra fecha.</p>`;
    return;
  }
  grid.innerHTML = slots.map(s => `<button class="slot" data-slot="${s}">${s}</button>`).join("");
  grid.querySelectorAll(".slot").forEach(b => {
    b.addEventListener("click", () => {
      grid.querySelectorAll(".slot").forEach(x => x.classList.remove("selected"));
      b.classList.add("selected");
      state.slot = b.dataset.slot;
      document.getElementById("to-step-3").disabled = false;
    });
  });
}

// ============================================================
// Resumen y pago
// ============================================================
function renderSummary() {
  const el = document.getElementById("summary");
  if (!state.service || !state.date || !state.slot) { el.innerHTML = ""; return; }
  el.innerHTML = `
    <div class="row"><span>Sesión</span><strong>${state.service.title}</strong></div>
    <div class="row"><span>Duración</span><strong>${state.service.duration} min</strong></div>
    <div class="row"><span>Modalidad</span><strong>${state.modality === "online" ? "Online (videollamada)" : "Presencial (Madrid)"}</strong></div>
    <div class="row"><span>Fecha</span><strong>${formatLongDate(state.date)}</strong></div>
    <div class="row"><span>Hora</span><strong>${state.slot} h (${CONFIG.timezone})</strong></div>
    <div class="row total"><span>Total a pagar</span><strong>${euro(state.service.price)}</strong></div>
  `;
}

function validateForm() {
  const form = document.getElementById("booking-form");
  const data = Object.fromEntries(new FormData(form).entries());
  const missing = ["name", "email", "phone", "first_time"].filter(k => !data[k]);
  if (missing.length) { alert("Por favor, completa todos los campos obligatorios."); return null; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) { alert("Introduce un email válido."); return null; }
  if (!form.querySelector('[name="consent"]').checked) { alert("Debes aceptar la política de privacidad."); return null; }
  return data;
}

function handleCheckout() {
  const data = validateForm();
  if (!data) return;
  if (!state.service || !state.date || !state.slot) {
    alert("Faltan datos de la reserva."); return;
  }

  const link = CONFIG.stripePaymentLinks[state.service.id];
  if (link) {
    // Pasa los datos como query params para que Stripe los muestre en el recibo
    const url = new URL(link);
    url.searchParams.set("client_reference_id", `${ymd(state.date)}_${state.slot}_${state.service.id}`);
    url.searchParams.set("prefilled_email", data.email);
    window.location.href = url.toString();
    return;
  }

  // Sin Stripe configurado → reserva simulada
  const key = ymd(state.date);
  if (!state.bookedSlots[key]) state.bookedSlots[key] = new Set();
  state.bookedSlots[key].add(state.slot);
  saveBooked();

  document.getElementById("done-email").textContent = data.email;
  document.getElementById("done-summary").innerHTML = document.getElementById("summary").innerHTML;
  goToStep("done");
}
