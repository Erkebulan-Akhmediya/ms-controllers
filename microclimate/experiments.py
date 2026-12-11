"""Эксперименты на имитационной модели и анализ результатов."""
from __future__ import annotations

import json
from pathlib import Path

from .controllers import IntelligentController, make_controller
from .disturbances import summer_workday, winter_workday
from .sensors import SensorFault
from .simulation import simulate
from .tuning import objective, tune

NAMES = {"onoff": "Двухпозиционный", "pid": "ПИД", "intelligent": "Интеллектуальный"}
COLORS = {"onoff": "#d62728", "pid": "#1f77b4", "intelligent": "#2ca02c"}
METRIC_ROWS = [
    ("comfort_all_pct", "Комфорт по всем параметрам, % времени", "{:.1f}"),
    ("comfort_t_pct", "Температура в норме, %", "{:.1f}"),
    ("comfort_rh_pct", "Влажность в норме, %", "{:.1f}"),
    ("comfort_co2_pct", "CO2 ≤ 1000 ppm, %", "{:.1f}"),
    ("discomfort_deg_h", "Дискомфорт, °C·ч", "{:.2f}"),
    ("co2_max_ppm", "Макс. CO2, ppm", "{:.0f}"),
    ("energy_kwh", "Электроэнергия за сутки, кВт·ч", "{:.1f}"),
    ("energy_heater_kwh", "  в т.ч. нагрев", "{:.1f}"),
    ("energy_cooler_kwh", "  в т.ч. кондиционер", "{:.1f}"),
    ("energy_fan_kwh", "  в т.ч. вентиляция", "{:.1f}"),
    ("energy_humidifier_kwh", "  в т.ч. увлажнение", "{:.1f}"),
    ("heater_starts", "Включений нагревателя", "{:d}"),
    ("cooler_starts", "Пусков компрессора", "{:d}"),
]


def _plt():
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    plt.rcParams.update({"font.size": 9, "axes.grid": True, "grid.alpha": 0.3})
    return plt


def table_md(results: dict) -> str:
    keys = list(results)
    head = "| Показатель | " + " | ".join(NAMES.get(k, k) for k in keys) + " |\n"
    head += "|---|" + "---:|" * len(keys) + "\n"
    rows = ""
    for key, title, fmt in METRIC_ROWS:
        rows += f"| {title} | " + " | ".join(fmt.format(results[k].metrics[key]) for k in keys) + " |\n"
    return head + rows


def plot_comparison(results: dict, path: Path, title: str):
    plt = _plt()
    fig, ax = plt.subplots(5, 1, figsize=(10, 11), sharex=True)
    first = next(iter(results.values()))
    t = first.log["t_h"]
    occ = first.log["occupants"]
    for a in ax:
        a.fill_between(t, 0, 1, where=[o > 0 for o in occ], transform=a.get_xaxis_transform(),
                       color="0.9", label="_nolegend_")
    for key, r in results.items():
        lab, col = NAMES.get(key, key), COLORS.get(key, None)
        ax[0].plot(t, r.log["t_air"], color=col, lw=1.2, label=lab)
        ax[1].plot(t, r.log["rh"], color=col, lw=1.2)
        ax[2].plot(t, r.log["co2"], color=col, lw=1.2)
        ax[3].plot(t, [p / 1000 for p in r.log["power_w"]], color=col, lw=0.8)
        ax[4].plot(t, r.log["fan"], color=col, lw=0.8)
    ax[0].plot(t, results.get("intelligent", first).log["setpoint"], "k--", lw=0.8, label="Уставка (интел.)")
    ax[0].set_ylabel("T, °C")
    fig.legend(*ax[0].get_legend_handles_labels(), loc="upper center", ncol=4, bbox_to_anchor=(0.5, 0.965))
    ax[1].set_ylabel("RH, %")
    ax[1].axhspan(30, 60, color="g", alpha=0.07)
    ax[2].set_ylabel("CO2, ppm")
    ax[2].axhline(1000, color="r", lw=0.8, ls=":")
    ax[3].set_ylabel("P, кВт")
    ax[4].set_ylabel("Вентиляция, доля")
    ax[4].set_xlabel("Время, ч")
    ax2 = ax[0].twinx()
    ax2.plot(t, first.log["t_out"], color="0.5", lw=0.8, ls=":")
    ax2.set_ylabel("T нар., °C")
    ax2.grid(False)
    fig.suptitle(title + " (серым - присутствие людей)")
    fig.tight_layout(rect=(0, 0, 1, 0.95))
    fig.savefig(path, dpi=110)
    plt.close(fig)


def plot_pair(a, b, labels, path: Path, title: str, t_range=None):
    plt = _plt()
    fig, ax = plt.subplots(3, 1, figsize=(10, 7.5), sharex=True)
    for r, lab, col in ((a, labels[0], "#1f77b4"), (b, labels[1], "#2ca02c")):
        t = r.log["t_h"]
        ax[0].plot(t, r.log["t_air"], color=col, label=lab)
        ax[0].plot(t, r.log["m_t"], color=col, lw=0.6, ls=":")
        ax[1].plot(t, r.log["co2"], color=col)
        ax[1].plot(t, r.log["m_co2"], color=col, lw=0.6, ls=":")
        ax[2].plot(t, r.log["heater"], color=col, lw=0.9)
        ax[2].plot(t, r.log["fan"], color=col, lw=0.9, ls="--")
    win = a.log["window"]
    for x in ax:
        x.fill_between(a.log["t_h"], 0, 1, where=[w > 0 for w in win], transform=x.get_xaxis_transform(),
                       color="orange", alpha=0.25)
    ax[0].set_ylabel("T, °C (пунктир - датчик)")
    ax[0].legend()
    ax[1].set_ylabel("CO2, ppm")
    ax[1].axhline(1000, color="r", lw=0.8, ls=":")
    ax[2].set_ylabel("нагрев (—), вент. (--)")
    ax[2].set_xlabel("Время, ч")
    if t_range:
        ax[2].set_xlim(*t_range)
    fig.suptitle(title)
    fig.tight_layout()
    fig.savefig(path, dpi=110)
    plt.close(fig)


def run_all(out: Path | str = "docs", quick: bool = False) -> dict:
    out = Path(out)
    (out / "img").mkdir(parents=True, exist_ok=True)
    report = {}
    md = ["# Результаты имитационных экспериментов\n",
          "Файл сформирован командой `python -m microclimate experiments`.\n"]

    # E1/E2 - сравнение регуляторов зимой и летом
    for code, factory, title in (("E1", winter_workday, "Зимний рабочий день"),
                                 ("E2", summer_workday, "Летний рабочий день")):
        sc = factory()
        res = {n: simulate(sc, make_controller(n, sc)) for n in ("onoff", "pid", "intelligent")}
        plot_comparison(res, out / "img" / f"{code.lower()}_{sc.name}.png", f"{code}. {title}")
        report[code] = {n: r.metrics for n, r in res.items()}
        e_on, e_int = res["onoff"].metrics["energy_kwh"], res["intelligent"].metrics["energy_kwh"]
        md += [f"\n## {code}. {title}: сравнение регуляторов\n",
               f"![{code}](img/{code.lower()}_{sc.name}.png)\n", table_md(res),
               f"\nЭкономия электроэнергии интеллектуального регулятора относительно двухпозиционного: "
               f"**{100 * (1 - e_int / e_on):.1f} %**, относительно ПИД: "
               f"**{100 * (1 - e_int / res['pid'].metrics['energy_kwh']):.1f} %**.\n"]

    # E3 - открытое окно 10:30-10:45
    sc = winter_workday(windows=[(10.5, 10.75)])
    pid = simulate(sc, make_controller("pid", sc), log_every=1)
    intel = simulate(sc, make_controller("intelligent", sc), log_every=1)
    plot_pair(pid, intel, ("ПИД", "Интеллектуальный"), out / "img" / "e3_window.png",
              "E3. Открытое окно 10:30-10:45 (оранжевым)", (10.0, 12.0))
    report["E3"] = {"pid": pid.metrics, "intelligent": intel.metrics, "events": intel.events}
    md += ["\n## E3. Возмущение: открытое окно 10:30–10:45\n", "![E3](img/e3_window.png)\n",
           table_md({"pid": pid, "intelligent": intel}),
           "\nЖурнал интеллектуального регулятора:\n"] + \
          [f"- {t / 3600:5.2f} ч - {msg}\n" for t, msg in intel.events if 10.0 <= t / 3600 <= 12.5]

    # E4 - отказы датчиков: залипание CO2 с 10:00, обрыв датчика температуры 14:00-15:00
    faults = [SensorFault("co2", "stuck", 9.1, 13.0), SensorFault("temperature", "dropout", 14.0, 15.0)]
    sc = winter_workday(faults=faults)
    no_diag = simulate(sc, IntelligentController(season="winter", fault_handling=False), log_every=1)
    diag = simulate(sc, IntelligentController(season="winter", fault_handling=True), log_every=1)
    plot_pair(no_diag, diag, ("без диагностики", "с диагностикой"), out / "img" / "e4_faults.png",
              "E4. Отказы: залипание CO2 9:06-13:00, обрыв датчика T 14-15 ч", (8.0, 18.0))
    report["E4"] = {"no_diag": no_diag.metrics, "diag": diag.metrics, "events": diag.events}
    md += ["\n## E4. Отказы датчиков\n", "![E4](img/e4_faults.png)\n",
           "| Показатель | Без диагностики | С диагностикой |\n|---|---:|---:|\n"]
    for key, title, fmt in METRIC_ROWS[:7]:
        md.append(f"| {title} | {fmt.format(no_diag.metrics[key])} | {fmt.format(diag.metrics[key])} |\n")
    md += ["\nЖурнал диагностики:\n"] + [f"- {t / 3600:5.2f} ч - {msg}\n" for t, msg in diag.events
                                         if "датчик" in msg]

    # E5 - настройка регулятора на модели и перенос параметров в контроллер
    sc = winter_workday()
    grid = {"kp": [0.3, 1.0], "ti": [600.0, 1800.0], "fuzzy_scale": [1.0, 1.1]} if quick else None
    tr = tune(sc, grid=grid)
    base = simulate(sc, IntelligentController(season="winter"))
    tuned = simulate(sc, IntelligentController(season="winter", **tr.best_params))
    report["E5"] = {"best_params": tr.best_params, "J_base": objective(base.metrics),
                    "J_tuned": objective(tuned.metrics), "base": base.metrics, "tuned": tuned.metrics,
                    "grid_size": len(tr.table)}
    plt = _plt()
    fig, ax = plt.subplots(figsize=(8, 3.6))
    js = [row[1] for row in tr.table]
    ax.bar(range(len(js)), js, color=["#2ca02c" if i == 0 else "#9ecae1" for i in range(len(js))])
    ax.set_xlabel("Вариант параметров (отсортировано по J)")
    ax.set_ylabel("Критерий J")
    ax.set_title("E5. Перебор параметров регулятора на имитационной модели")
    fig.tight_layout()
    fig.savefig(out / "img" / "e5_tuning.png", dpi=110)
    plt.close(fig)
    md += ["\n## E5. Настройка регулятора на имитационной модели\n", "![E5](img/e5_tuning.png)\n",
           f"Проверено вариантов: {len(tr.table)}. Критерий: J = E + 10·D + 0,5·(100 − K), где E — энергия, "
           f"кВт·ч; D — дискомфорт, °C·ч; K — доля комфортного времени, %.\n\n",
           f"Лучшие параметры: `{tr.best_params}`; J до настройки = {objective(base.metrics):.2f}, "
           f"после = {objective(tuned.metrics):.2f}.\n"]

    (out / "results.md").write_text("".join(md), encoding="utf-8")
    (out / "results.json").write_text(json.dumps(report, ensure_ascii=False, indent=1, default=str),
                                      encoding="utf-8")
    return report
