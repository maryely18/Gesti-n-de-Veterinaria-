"use strict";

const API_URL = "http://127.0.0.1:5001/api";
const RESOURCE_CONFIG = {
  mascotas: {
    title: "Mascotas",
    description: "Administra los pacientes y la información de sus propietarios.",
    singular: "mascota",
    newLabel: "Nueva mascota",
    fields: [
      { key: "nombre", label: "Nombre", required: true },
      { key: "especie", label: "Especie", type: "select", required: true, options: ["Perro", "Gato", "Ave", "Roedor", "Reptil", "Otro"] },
      { key: "raza", label: "Raza" },
      { key: "edad", label: "Edad (años)", type: "number", min: 0 },
      { key: "propietario", label: "Propietario", required: true },
      { key: "telefono", label: "Teléfono", type: "tel" },
    ],
    columns: [["id", "ID"], ["nombre", "Nombre"], ["especie", "Especie"], ["raza", "Raza"], ["edad", "Edad"], ["propietario", "Propietario"], ["telefono", "Teléfono"]],
    search: ["nombre", "especie", "raza", "propietario", "telefono"],
  },
  citas: {
    title: "Citas",
    description: "Programa y consulta las citas de la clínica.",
    singular: "cita",
    newLabel: "Nueva cita",
    fields: [
      { key: "mascota_id", label: "Mascota", type: "pet", required: true },
      { key: "empleado_id", label: "Atiende", type: "employee" },
      { key: "fecha", label: "Fecha", type: "date", required: true },
      { key: "hora", label: "Hora", type: "time", required: true },
      { key: "motivo", label: "Motivo", required: true, wide: true },
      { key: "estado", label: "Estado", type: "select", options: ["Pendiente", "Confirmada", "Completada", "Cancelada"], default: "Pendiente" },
    ],
    columns: [["fecha", "Fecha"], ["hora", "Hora"], ["mascota_nombre", "Mascota"], ["empleado_nombre", "Atiende"], ["motivo", "Motivo"], ["estado", "Estado"]],
    search: ["fecha", "hora", "mascota_nombre", "empleado_nombre", "motivo", "estado"],
    statusField: "estado",
  },
  historial: {
    title: "Historial clínico",
    description: "Consulta y registra diagnósticos, tratamientos y notas médicas.",
    singular: "registro clínico",
    newLabel: "Nuevo registro clínico",
    fields: [
      { key: "mascota_id", label: "Mascota", type: "pet", required: true },
      { key: "cita_id", label: "Cita asociada (opcional)", type: "appointment" },
      { key: "fecha", label: "Fecha", type: "date", required: true },
      { key: "diagnostico", label: "Diagnóstico", required: true, wide: true },
      { key: "tratamiento", label: "Tratamiento", wide: true },
      { key: "notas", label: "Notas", type: "textarea", wide: true },
    ],
    columns: [["fecha", "Fecha"], ["mascota_nombre", "Mascota"], ["cita_resumen", "Cita asociada"], ["diagnostico", "Diagnóstico"], ["tratamiento", "Tratamiento"], ["notas", "Notas"]],
    search: ["fecha", "mascota_nombre", "cita_resumen", "diagnostico", "tratamiento", "notas"],
  },
  facturas: {
    title: "Facturación",
    description: "Gestiona los cargos y revisa los pagos pendientes.",
    singular: "factura",
    newLabel: "Nueva factura",
    fields: [
      { key: "mascota_id", label: "Mascota", type: "pet", required: true },
      { key: "fecha", label: "Fecha", type: "date", required: true },
      { key: "concepto", label: "Concepto", required: true, wide: true },
      { key: "monto", label: "Monto ($)", type: "number", min: "0.01", step: "0.01", required: true },
      { key: "estado", label: "Estado", type: "select", options: ["Pendiente", "Pagada", "Anulada"], default: "Pendiente" },
    ],
    columns: [["id", "Nº"], ["fecha", "Fecha"], ["mascota_nombre", "Mascota"], ["propietario", "Propietario"], ["concepto", "Concepto"], ["monto", "Monto"], ["estado", "Estado"]],
    search: ["fecha", "mascota_nombre", "propietario", "concepto", "estado"],
    statusField: "estado",
  },
  empleados: {
    title: "Empleados",
    description: "Mantén al día la información del equipo veterinario.",
    singular: "empleado",
    newLabel: "Nuevo empleado",
    fields: [
      { key: "nombre", label: "Nombre", required: true },
      { key: "cargo", label: "Cargo", type: "select", options: ["Veterinario", "Asistente", "Recepcionista", "Groomer", "Administrador"], required: true },
      { key: "telefono", label: "Teléfono", type: "tel" },
      { key: "email", label: "Correo electrónico", type: "email" },
    ],
    columns: [["id", "ID"], ["nombre", "Nombre"], ["cargo", "Cargo"], ["telefono", "Teléfono"], ["email", "Correo"]],
    search: ["nombre", "cargo", "telefono", "email"],
  },
};

const storedPage = sessionStorage.getItem("vetcare-current-page");
const state = {
  page: storedPage === "inicio" || RESOURCE_CONFIG[storedPage] ? storedPage : "inicio",
  data: [],
  pets: [],
  employees: [],
  appointments: [],
  search: "",
  status: "",
  historyPetId: Number(sessionStorage.getItem("vetcare-history-pet-id")) || null,
  calendarMonth: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  editingId: null,
  renderToken: 0,
};

const content = document.querySelector("#page-content");
const dialog = document.querySelector("#record-dialog");
const form = document.querySelector("#record-form");
const formFields = document.querySelector("#form-fields");
const todayISO = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? escapeHTML(value) : new Intl.DateTimeFormat("es", {
    day: "2-digit", month: "2-digit", year: "numeric",
  }).format(date);
}

function currency(value) {
  return new Intl.NumberFormat("es-DO", {
    style: "currency", currency: "DOP", maximumFractionDigits: 2,
  }).format(Number(value) || 0);
}

async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}/${path}`, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        "No se pudo conectar con la API. Inicia el backend en http://127.0.0.1:5001 y verifica el puerto CORS del frontend.",
      );
    }
    throw error;
  }
  if (!response.ok) {
    let message = `El servidor respondió con HTTP ${response.status}.`;
    try {
      const body = await response.json();
      if (body.error) message = body.error;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
    throw new Error(message);
  }
  if (response.status === 204) return null;
  return response.json();
}

function toast(message, error = false) {
  const item = document.createElement("div");
  item.className = `toast${error ? " error" : ""}`;
  item.setAttribute("role", error ? "alert" : "status");

  const icon = document.createElement("i");
  icon.className = `toast-icon fa-solid ${error ? "fa-circle-exclamation" : "fa-circle-check"}`;
  icon.setAttribute("aria-hidden", "true");

  const text = document.createElement("span");
  text.textContent = message;

  const close = document.createElement("button");
  close.className = "toast-close";
  close.type = "button";
  close.setAttribute("aria-label", "Cerrar notificación");
  close.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';

  const dismiss = () => item.remove();
  close.addEventListener("click", dismiss);
  item.append(icon, text, close);
  document.querySelector("#toast-region").append(item);
  window.setTimeout(dismiss, 5000);
}

function rememberPendingNotice(message) {
  const createdAt = String(Date.now());
  sessionStorage.setItem("vetcare-pending-notice", message);
  sessionStorage.setItem("vetcare-pending-notice-created-at", createdAt);
  window.setTimeout(() => {
    if (sessionStorage.getItem("vetcare-pending-notice") === message
      && sessionStorage.getItem("vetcare-pending-notice-created-at") === createdAt) {
      clearPendingNotice();
    }
  }, 5000);
}

function clearPendingNotice() {
  sessionStorage.removeItem("vetcare-pending-notice");
  sessionStorage.removeItem("vetcare-pending-notice-created-at");
}

function confirmAction(message) {
  const confirmDialog = document.querySelector("#confirm-dialog");
  const confirmButton = document.querySelector("#confirm-delete");
  const cancelButton = document.querySelector("#cancel-delete");
  document.querySelector("#confirm-message").textContent = message;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (confirmed) => {
      if (settled) return;
      settled = true;
      confirmButton.removeEventListener("click", onConfirm);
      cancelButton.removeEventListener("click", onCancel);
      confirmDialog.removeEventListener("cancel", onEscape);
      confirmDialog.removeEventListener("click", onBackdrop);
      confirmDialog.close();
      resolve(confirmed);
    };
    const onConfirm = () => finish(true);
    const onCancel = () => finish(false);
    const onEscape = (event) => {
      event.preventDefault();
      finish(false);
    };
    const onBackdrop = (event) => {
      if (event.target === confirmDialog) finish(false);
    };

    confirmButton.addEventListener("click", onConfirm);
    cancelButton.addEventListener("click", onCancel);
    confirmDialog.addEventListener("cancel", onEscape);
    confirmDialog.addEventListener("click", onBackdrop);
    confirmDialog.showModal();
    cancelButton.focus();
  });
}

function setActiveNav(page) {
  document.querySelectorAll(".nav-link").forEach((button) => {
    button.classList.toggle("active", button.dataset.page === page);
  });
}

function goTo(page) {
  if (page !== "historial") {
    state.historyPetId = null;
    sessionStorage.removeItem("vetcare-history-pet-id");
  }
  state.page = page;
  sessionStorage.setItem("vetcare-current-page", page);
  state.search = "";
  state.status = "";
  setActiveNav(page);
  document.querySelector("#sidebar").classList.remove("open");
  if (page === "inicio") renderDashboard();
  else renderResource(page);
}

async function loadLookups() {
  const [pets, employees, appointments] = await Promise.all([
    api("mascotas"),
    api("empleados"),
    state.page === "historial" ? api("citas") : Promise.resolve([]),
  ]);
  state.pets = pets;
  state.employees = employees;
  state.appointments = appointments;
}

function renderStatCard(icon, color, value, label, trend, points) {
  return `<article class="stat-card">
    <div class="stat-icon ${color}"><i class="${icon}" aria-hidden="true"></i></div>
    <div class="stat-copy"><strong class="stat-value">${escapeHTML(value)}</strong><span class="stat-label">${escapeHTML(label)}</span><span class="stat-trend">${escapeHTML(trend)}</span></div>
    <svg class="stat-spark" viewBox="0 0 100 35" preserveAspectRatio="none" aria-hidden="true"><path d="${points}"/></svg>
  </article>`;
}

function appointmentChart(appointments) {
  const months = [];
  const current = new Date();
  for (let offset = 5; offset >= 0; offset -= 1) {
    months.push(new Date(current.getFullYear(), current.getMonth() - offset, 1));
  }
  const values = months.map((month) => appointments.filter((item) => {
    const date = new Date(`${item.fecha}T12:00:00`);
    return date.getFullYear() === month.getFullYear() && date.getMonth() === month.getMonth();
  }).length);
  const max = Math.max(4, ...values);
  const width = 410, height = 152, left = 32, right = 12, top = 12, bottom = 25;
  const x = (index) => left + index * (width - left - right) / (values.length - 1);
  const y = (value) => top + (max - value) * (height - top - bottom) / max;
  const line = values.map((value, index) => `${index ? "L" : "M"}${x(index)},${y(value)}`).join(" ");
  const area = `${line} L${x(values.length - 1)},${height - bottom} L${x(0)},${height - bottom} Z`;
  const ticks = [0, Math.ceil(max / 3), Math.ceil(max * 2 / 3), max].filter((value, index, list) => list.indexOf(value) === index);
  return `<div class="chart-wrap"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Citas registradas en los últimos seis meses">
    <defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#4c91f8" stop-opacity=".28"/><stop offset="1" stop-color="#4c91f8" stop-opacity=".03"/></linearGradient></defs>
    ${ticks.map((tick) => `<line class="chart-gridline" x1="${left}" y1="${y(tick)}" x2="${width - right}" y2="${y(tick)}"/><text class="chart-label" x="5" y="${y(tick) + 3}">${tick}</text>`).join("")}
    ${months.map((month, index) => `<line class="chart-gridline" x1="${x(index)}" y1="${top}" x2="${x(index)}" y2="${height - bottom}"/><text class="chart-label" x="${x(index)}" y="${height - 6}" text-anchor="middle">${new Intl.DateTimeFormat("es", { month: "short" }).format(month)}</text>`).join("")}
    <path class="chart-area" d="${area}"/><path class="chart-line" d="${line}"/>
    ${values.map((value, index) => `<circle class="chart-dot" cx="${x(index)}" cy="${y(value)}" r="4"/>`).join("")}
  </svg></div>`;
}

function calendarMarkup(appointments) {
  const month = state.calendarMonth;
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstDay = new Date(year, monthIndex, 1);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const prevDays = new Date(year, monthIndex, 0).getDate();
  const today = todayISO();
  const appointmentDates = new Set(appointments.map((item) => item.fecha));
  const cells = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"]
    .map((day) => `<div class="calendar-cell weekday">${day}</div>`)
    .join("");
  const adjustedOffset = firstDay.getDay();
  let dateCells = "";
  for (let index = 0; index < 42; index += 1) {
    let day, cellMonth = monthIndex, cellYear = year;
    if (index < adjustedOffset) {
      day = prevDays - adjustedOffset + index + 1;
      cellMonth -= 1;
      if (cellMonth < 0) { cellMonth = 11; cellYear -= 1; }
    } else if (index >= adjustedOffset + daysInMonth) {
      day = index - adjustedOffset - daysInMonth + 1;
      cellMonth += 1;
      if (cellMonth > 11) { cellMonth = 0; cellYear += 1; }
    } else {
      day = index - adjustedOffset + 1;
    }
    const dateKey = `${cellYear}-${String(cellMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const classes = ["calendar-cell"];
    if (cellMonth !== monthIndex) classes.push("muted");
    if (dateKey === today) classes.push("today");
    if (appointmentDates.has(dateKey)) classes.push("has-appointment");
    dateCells += `<div class="${classes.join(" ")}"><span>${day}</span></div>`;
  }
  return `<div class="calendar">
    <div class="calendar-header"><button data-calendar="-1" aria-label="Mes anterior"><i class="fa-solid fa-chevron-left" aria-hidden="true"></i></button><span>${new Intl.DateTimeFormat("es", { month: "long", year: "numeric" }).format(month)}</span><button data-calendar="1" aria-label="Mes siguiente"><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button></div>
    <div class="calendar-grid">${cells}${dateCells}</div>
  </div>`;
}

function petImage(species, name) {
  const imageBySpecies = {
    Perro: "photo-1552053831-71594a27632d",
    Gato: "photo-1573865526739-10659fec78a5",
    Ave: "photo-1552728089-57bdde30beb3",
    Roedor: "photo-1425082661705-1834bfd09dca",
    Reptil: "photo-1535591273668-578e31182c4f",
  };
  const image = imageBySpecies[species] || imageBySpecies.Perro;
  const alt = name ? `${name}, ${species || "mascota"}` : species || "Mascota";
  return `<img class="pet-avatar-image" src="https://images.unsplash.com/${image}?auto=format&amp;fit=crop&amp;w=100&amp;h=100&amp;q=75" alt="${escapeHTML(alt)}" loading="lazy">`;
}

function appointmentRows(appointments) {
  if (!appointments.length) return `<div class="empty-state">No hay citas próximas registradas.</div>`;
  return appointments.slice(0, 4).map((appointment) => `
    <div class="appointment-row">
      <span class="time-pill">${escapeHTML(appointment.hora)}</span>
      <span class="pet-avatar">${petImage(appointment.mascota_especie, appointment.mascota_nombre)}</span>
      <span class="appointment-name"><strong>${escapeHTML(appointment.mascota_nombre)}</strong><small>${escapeHTML(appointment.propietario || "")}</small></span>
      <span class="appointment-reason">${escapeHTML(appointment.motivo)}</span>
      <span class="status ${statusClass(appointment.estado)}">${escapeHTML(appointment.estado)}</span>
    </div>`).join("");
}

function patientRows(pets) {
  if (!pets.length) return `<div class="empty-state">Aún no hay mascotas registradas.</div>`;
  return pets.slice(0, 4).map((pet) => `
    <div class="patient-row">
      <span class="pet-avatar">${petImage(pet.especie, pet.nombre)}</span>
      <span class="patient-name"><strong>${escapeHTML(pet.nombre)}</strong><small>${escapeHTML(pet.especie)}${pet.raza ? ` · ${escapeHTML(pet.raza)}` : ""}</small></span>
      <span class="patient-owner">${escapeHTML(pet.propietario)}</span>
      <span class="patient-date">${escapeHTML(pet.telefono || "—")}</span>
      <button class="small-button" data-page="mascotas">Ver</button>
    </div>`).join("");
}

function statusClass(value) {
  const status = String(value || "").toLowerCase();
  return ["confirmada", "pendiente", "completada", "cancelada", "pagada", "anulada"].includes(status) ? status : "default";
}

async function renderDashboard() {
  const renderToken = ++state.renderToken;
  content.innerHTML = `<div class="loading">Cargando resumen de la clínica…</div>`;
  try {
    const [pets, appointments, histories, invoices] = await Promise.all([
      api("mascotas"), api("citas"), api("historial"), api("facturas"),
    ]);
    if (renderToken !== state.renderToken || state.page !== "inicio") return;
    state.pets = pets;
    const today = todayISO();
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const monthAppointments = appointments.filter((item) => item.fecha.startsWith(monthKey));
    const monthHistories = histories.filter((item) => item.fecha.startsWith(monthKey));
    const monthlyIncome = invoices.filter((item) => item.fecha.startsWith(monthKey) && item.estado !== "Anulada")
      .reduce((sum, item) => sum + Number(item.monto || 0), 0);
    const todayAppointments = appointments.filter((item) => item.fecha === today);
    const upcoming = appointments.filter((item) => item.fecha >= today && item.estado !== "Cancelada")
      .sort((a, b) => `${a.fecha} ${a.hora}`.localeCompare(`${b.fecha} ${b.hora}`));
    const sortedPets = [...pets].sort((a, b) => b.id - a.id);
    content.innerHTML = `
      <section class="welcome">
        <div class="welcome-copy"><h1>¡Bienvenido a VetCare!</h1><p>Aquí tienes un resumen de la actividad de tu veterinaria.</p></div>
        <div class="welcome-art" aria-hidden="true">
          <img class="hero-pet hero-pet-dog" src="https://images.unsplash.com/photo-1552053831-71594a27632d?auto=format&amp;fit=crop&amp;w=400&amp;h=400&amp;q=80" alt="">
          <img class="hero-pet" src="https://images.unsplash.com/photo-1573865526739-10659fec78a5?auto=format&amp;fit=crop&amp;w=320&amp;h=360&amp;q=80" alt="">
        </div>
      </section>
      <section class="stats-grid" aria-label="Resumen">
        ${renderStatCard("fa-solid fa-calendar-day", "blue", todayAppointments.length, "Citas hoy", `${monthAppointments.length} este mes`, "M0 29 C18 26 19 13 34 19 S52 27 66 12 S84 19 100 5")}
        ${renderStatCard("fa-solid fa-paw", "green", pets.length, "Mascotas registradas", "Pacientes de la clínica", "M0 29 C17 28 24 20 34 23 S49 9 60 17 S81 21 100 4")}
        ${renderStatCard("fa-solid fa-stethoscope", "purple", monthHistories.length, "Consultas este mes", "Registros clínicos", "M0 29 C13 23 25 29 38 14 S52 21 66 13 S84 18 100 5")}
        ${renderStatCard("fa-solid fa-dollar-sign", "orange", currency(monthlyIncome), "Ingresos este mes", "Facturas no anuladas", "M0 29 C14 28 17 20 32 22 S50 9 63 17 S81 13 100 4")}
      </section>
      <section class="dashboard-grid">
        <article class="panel chart-panel">
          <div class="panel-heading"><h2 class="panel-title"><span class="panel-icon"><i class="fa-solid fa-chart-line" aria-hidden="true"></i></span>Citas por mes</h2></div>
          ${appointmentChart(appointments)}
        </article>
        <article class="panel">
          <div class="panel-heading"><h2 class="panel-title"><span class="panel-icon"><i class="fa-solid fa-calendar-check" aria-hidden="true"></i></span>Próximas citas</h2><button class="link-button" data-page="citas">Ver todas <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></button></div>
          <div class="appointment-list">${appointmentRows(upcoming)}</div>
        </article>
        <article class="panel lower-left">
          <div class="panel-heading"><h2 class="panel-title"><span class="panel-icon"><i class="fa-solid fa-paw" aria-hidden="true"></i></span>Últimas mascotas</h2><button class="link-button" data-page="mascotas">Ver todas <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></button></div>
          <div class="patient-list">${patientRows(sortedPets)}</div>
        </article>
        <article class="panel">
          <div class="panel-heading"><h2 class="panel-title"><span class="panel-icon"><i class="fa-solid fa-calendar-days" aria-hidden="true"></i></span>Calendario de citas</h2></div>
          ${calendarMarkup(appointments)}
        </article>
      </section>`;
  } catch (error) {
    if (renderToken !== state.renderToken || state.page !== "inicio") return;
    content.innerHTML = `<div class="panel empty-state">No se pudo cargar el resumen. ${escapeHTML(error.message)}<br><button class="button button-primary" data-retry="dashboard">Reintentar</button></div>`;
  }
}

function valueForCell(row, key) {
  if (key === "fecha") return formatDate(row[key]);
  if (key === "monto") return currency(row[key]);
  if (key === "estado") return `<span class="status ${statusClass(row[key])}">${escapeHTML(row[key])}</span>`;
  return escapeHTML(row[key] === null || row[key] === "" ? "—" : row[key]);
}

function renderTableRows(config, rows) {
  if (!rows.length) return `<tr><td colspan="${config.columns.length + 1}"><div class="empty-state">No hay ${config.singular === "mascota" ? "mascotas" : "registros"} para mostrar.</div></td></tr>`;
  return rows.map((row) => `<tr>
    ${config.columns.map(([key]) => `<td>${valueForCell(row, key)}</td>`).join("")}
    <td><div class="row-actions">
      ${state.page === "mascotas" ? `<button class="action-button" data-action="history" data-id="${row.id}"><i class="fa-solid fa-notes-medical" aria-hidden="true"></i>Historial</button>` : ""}
      <button class="action-button" data-action="edit" data-id="${row.id}"><i class="fa-solid fa-pen" aria-hidden="true"></i>Editar</button>
      <button class="action-button danger" data-action="delete" data-id="${row.id}"><i class="fa-solid fa-trash" aria-hidden="true"></i>Eliminar</button>
    </div></td>
  </tr>`).join("");
}

function visibleRows(config) {
  const query = state.search.trim().toLocaleLowerCase("es");
  return state.data.filter((row) => {
    const matchesText = !query || config.search.some((key) => String(row[key] ?? "").toLocaleLowerCase("es").includes(query));
    const matchesStatus = !state.status || row[config.statusField] === state.status;
    return matchesText && matchesStatus;
  });
}

async function renderResource(resource) {
  const config = RESOURCE_CONFIG[resource];
  if (!config) return renderDashboard();
  const renderToken = ++state.renderToken;
  content.innerHTML = `<div class="loading">Cargando ${escapeHTML(config.title.toLowerCase())}…</div>`;
  try {
    if (resource === "citas" || resource === "facturas" || resource === "historial") await loadLookups();
    if (renderToken !== state.renderToken || state.page !== resource) return;
    const query = resource === "historial" && state.historyPetId ? `?mascota_id=${encodeURIComponent(state.historyPetId)}` : "";
    const data = await api(`${resource}${query}`);
    if (renderToken !== state.renderToken || state.page !== resource) return;
    state.data = data;
    const extra = resource === "facturas" ? `
      <div class="summary-strip"><span>Facturado <strong>${currency(state.data.filter((row) => row.estado !== "Anulada").reduce((sum, row) => sum + Number(row.monto), 0))}</strong></span>
      <span>Pendiente <strong>${currency(state.data.filter((row) => row.estado === "Pendiente").reduce((sum, row) => sum + Number(row.monto), 0))}</strong></span></div>` : "";
    content.innerHTML = `
      <header class="page-heading">
        <div><span class="eyebrow">VETCARE · GESTIÓN</span><h1>${escapeHTML(config.title)}</h1><p>${escapeHTML(config.description)}</p></div>
        <button class="button button-primary" data-action="create"><i class="fa-solid fa-plus" aria-hidden="true"></i>${escapeHTML(config.newLabel)}</button>
      </header>
      ${extra}
      <section class="panel table-panel">
        <div class="table-tools">
          <label class="search-box"><span><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i></span><input id="table-search" type="search" placeholder="Buscar ${escapeHTML(config.title.toLowerCase())}..." value="${escapeHTML(state.search)}"></label>
          ${config.statusField ? `<select class="filter-select" id="status-filter" aria-label="Filtrar por estado"><option value="">Todos los estados</option>${(resource === "citas" ? ["Pendiente", "Confirmada", "Completada", "Cancelada"] : ["Pendiente", "Pagada", "Anulada"]).map((status) => `<option ${state.status === status ? "selected" : ""}>${status}</option>`).join("")}</select>` : `<span class="muted-count">${state.data.length} registros</span>`}
        </div>
        <div class="table-wrap"><table class="data-table">
          <thead><tr>${config.columns.map(([, label]) => `<th>${escapeHTML(label)}</th>`).join("")}<th>Acciones</th></tr></thead>
          <tbody id="table-body">${renderTableRows(config, visibleRows(config))}</tbody>
        </table></div>
        <div class="table-footer"><span id="table-count">${visibleRows(config).length} de ${state.data.length} registros</span><span>VetCare · Datos actualizados</span></div>
      </section>`;
    document.querySelector("#table-search").addEventListener("input", (event) => {
      state.search = event.target.value;
      updateTable(config);
    });
    const filter = document.querySelector("#status-filter");
    if (filter) filter.addEventListener("change", (event) => {
      state.status = event.target.value;
      updateTable(config);
    });
  } catch (error) {
    if (renderToken !== state.renderToken || state.page !== resource) return;
    content.innerHTML = `<div class="panel empty-state">No se pudo cargar ${escapeHTML(config.title.toLowerCase())}. ${escapeHTML(error.message)}<br><button class="button button-primary" data-retry="resource">Reintentar</button></div>`;
  }
}

function updateTable(config) {
  const rows = visibleRows(config);
  document.querySelector("#table-body").innerHTML = renderTableRows(config, rows);
  document.querySelector("#table-count").textContent = `${rows.length} de ${state.data.length} registros`;
}

function fieldControl(field, value = "", petId = null) {
  const required = field.required ? "required" : "";
  const wide = field.wide ? " wide" : "";
  const fieldValue = value ?? field.default ?? (field.type === "date" ? todayISO() : "");
  let control;
  if (field.type === "select" || field.type === "pet" || field.type === "employee" || field.type === "appointment") {
    let options = field.options || [];
    if (field.type === "pet") options = state.pets.map((pet) => ({
      value: pet.id, label: `${pet.nombre} (${pet.propietario}) #${pet.id}`,
    }));
    if (field.type === "employee") options = state.employees.map((employee) => ({
      value: employee.id, label: `${employee.nombre} (${employee.cargo}) #${employee.id}`,
    }));
    if (field.type === "appointment") {
      const selectedPetId = Number(petId || state.historyPetId);
      options = appointmentsForPet(selectedPetId);
    }
    const optionMarkup = options.map((option) => {
      const entry = typeof option === "string" ? { value: option, label: option } : option;
      return `<option value="${escapeHTML(entry.value)}" ${String(entry.value) === String(fieldValue) ? "selected" : ""}>${escapeHTML(entry.label)}</option>`;
    }).join("");
    const emptyLabel = field.type === "appointment"
      ? options.length ? "Sin cita asociada" : "No hay citas para esta mascota"
      : field.required ? "Selecciona una opción" : "Sin asignar";
    control = `<select class="form-control" name="${field.key}" ${required}><option value="">${emptyLabel}</option>${optionMarkup}</select>`;
  } else if (field.type === "textarea") {
    control = `<textarea class="form-control" name="${field.key}" ${required}>${escapeHTML(fieldValue)}</textarea>`;
  } else {
    const type = field.type || "text";
    const attributes = [
      field.min !== undefined ? `min="${escapeHTML(field.min)}"` : "",
      field.step ? `step="${escapeHTML(field.step)}"` : "",
    ].filter(Boolean).join(" ");
    control = `<input class="form-control" name="${field.key}" type="${type}" value="${escapeHTML(fieldValue)}" ${attributes} ${required}>`;
  }
  return `<div class="form-field${wide ? " wide" : ""}"><label for="field-${field.key}">${escapeHTML(field.label)}${field.required ? " *" : ""}</label>${control.replace(`name="${field.key}"`, `id="field-${field.key}" name="${field.key}"`)}</div>`;
}

function appointmentsForPet(petId) {
  if (!petId) return [];
  return state.appointments
    .filter((appointment) => Number(appointment.mascota_id) === Number(petId))
    .map((appointment) => ({
      value: appointment.id,
      label: `${formatDate(appointment.fecha)} · ${appointment.hora} · ${appointment.motivo} (${appointment.estado})`,
    }));
}

function updateAppointmentOptions(petId) {
  const select = form.elements.namedItem("cita_id");
  if (!select) return;
  const selectedId = select.value;
  const options = appointmentsForPet(petId);
  const emptyLabel = options.length ? "Sin cita asociada" : "No hay citas para esta mascota";
  select.innerHTML = `<option value="">${emptyLabel}</option>${options.map((option) => `
    <option value="${escapeHTML(option.value)}">${escapeHTML(option.label)}</option>`).join("")}`;
  if (options.some((option) => String(option.value) === selectedId)) select.value = selectedId;
}

async function openRecordDialog(record = null) {
  const config = RESOURCE_CONFIG[state.page];
  if (["citas", "facturas", "historial"].includes(state.page)) {
    try { await loadLookups(); } catch (error) { toast(error.message, true); return; }
  }
  state.editingId = record ? record.id : null;
  document.querySelector("#dialog-title").textContent = record ? `Editar ${config.singular}` : config.newLabel;
  formFields.innerHTML = config.fields.map((field) => {
    const initial = record ? record[field.key] : field.key === "mascota_id" && state.page === "historial" && state.historyPetId ? state.historyPetId : undefined;
    if (field.type === "appointment") {
      return fieldControl(field, initial, record?.mascota_id || state.historyPetId);
    }
    return fieldControl(field, initial);
  }).join("");
  dialog.showModal();
}

async function saveRecord(event) {
  if (event) event.preventDefault();
  const saveButton = document.querySelector("#save-record");
  if (saveButton.disabled || !form.reportValidity()) return;
  saveButton.disabled = true;
  const resource = state.page;
  const editingId = state.editingId;
  const config = RESOURCE_CONFIG[resource];
  const payload = {};
  for (const field of config.fields) {
    const control = form.elements.namedItem(field.key);
    let value = control.value;
    if (field.type === "number") value = value === "" ? null : Number(value);
    else if (field.type === "pet" || field.type === "employee" || field.type === "appointment") value = value === "" ? null : Number(value);
    else value = value.trim() === "" ? null : value.trim();
    if (value !== null || field.required || editingId === null || field.type === "appointment") payload[field.key] = value;
  }
  const completedMessage = editingId === null
    ? "El registro se guardó y la lista se actualizó."
    : "Los cambios se guardaron y la lista se actualizó.";
  rememberPendingNotice(completedMessage);
  try {
    const method = editingId === null ? "POST" : "PUT";
    const path = editingId === null ? resource : `${resource}/${editingId}`;
    await api(path, { method, body: JSON.stringify(payload) });
    dialog.close();
    toast(editingId === null ? "Registro creado correctamente." : "Cambios guardados correctamente.");
    if (state.page === resource) await renderResource(resource);
  } catch (error) {
    clearPendingNotice();
    toast(error.message, true);
  } finally {
    saveButton.disabled = false;
  }
}

async function deleteRecord(id) {
  const resource = state.page;
  const config = RESOURCE_CONFIG[resource];
  const record = state.data.find((item) => item.id === id);
  const label = record?.nombre || record?.mascota_nombre || config.singular;
  if (!await confirmAction(`Vas a eliminar "${label}". Esta acción no se puede deshacer.`)) return;
  rememberPendingNotice("El registro se eliminó y la lista se actualizó.");
  try {
    await api(`${resource}/${id}`, { method: "DELETE" });
    toast("Registro eliminado.");
    if (state.page === resource) await renderResource(resource);
  } catch (error) {
    clearPendingNotice();
    toast(error.message, true);
  }
}

document.addEventListener("click", async (event) => {
  const nav = event.target.closest("[data-page]");
  if (nav) {
    event.preventDefault();
    goTo(nav.dataset.page);
    return;
  }
  const calendarButton = event.target.closest("[data-calendar]");
  if (calendarButton) {
    state.calendarMonth.setMonth(state.calendarMonth.getMonth() + Number(calendarButton.dataset.calendar));
    renderDashboard();
    return;
  }
  const action = event.target.closest("[data-action]");
  if (action) {
    const id = Number(action.dataset.id);
    if (action.dataset.action === "create") await openRecordDialog();
    else if (action.dataset.action === "edit") await openRecordDialog(state.data.find((item) => item.id === id));
    else if (action.dataset.action === "delete") await deleteRecord(id);
    else if (action.dataset.action === "history") {
      state.historyPetId = id;
      state.page = "historial";
      sessionStorage.setItem("vetcare-current-page", "historial");
      sessionStorage.setItem("vetcare-history-pet-id", String(id));
      setActiveNav("historial");
      renderResource("historial");
    }
    return;
  }
  if (event.target.closest("[data-retry='dashboard']")) renderDashboard();
  else if (event.target.closest("[data-retry='resource']")) renderResource(state.page);
});

form.addEventListener("submit", saveRecord);
form.addEventListener("change", (event) => {
  if (event.target.name === "mascota_id" && state.page === "historial") {
    updateAppointmentOptions(event.target.value);
  }
});
document.querySelector("#save-record").addEventListener("click", () => saveRecord());
form.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && event.target.matches("input, select")) {
    event.preventDefault();
    saveRecord();
  }
});
document.querySelectorAll("[data-close-dialog]").forEach((button) => {
  button.addEventListener("click", () => dialog.close());
});
document.querySelector("#menu-toggle").addEventListener("click", () => {
  document.querySelector("#sidebar").classList.toggle("open");
});
document.addEventListener("click", (event) => {
  const sidebar = document.querySelector("#sidebar");
  if (window.innerWidth <= 700 && sidebar.classList.contains("open")
    && !sidebar.contains(event.target) && !event.target.closest("#menu-toggle")) {
    sidebar.classList.remove("open");
  }
});

setActiveNav(state.page);
if (state.page === "inicio") renderDashboard();
else renderResource(state.page);
const pendingNotice = sessionStorage.getItem("vetcare-pending-notice");
const pendingNoticeCreatedAt = Number(sessionStorage.getItem("vetcare-pending-notice-created-at"));
const pendingNoticeLifetime = 5000 - (Date.now() - pendingNoticeCreatedAt);
if (pendingNotice && pendingNoticeLifetime > 0) {
  window.setTimeout(() => toast(pendingNotice), 250);
  window.setTimeout(() => {
    if (sessionStorage.getItem("vetcare-pending-notice") === pendingNotice
      && sessionStorage.getItem("vetcare-pending-notice-created-at") === String(pendingNoticeCreatedAt)) {
      clearPendingNotice();
    }
  }, pendingNoticeLifetime);
} else clearPendingNotice();
