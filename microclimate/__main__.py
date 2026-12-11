"""Командная строка: python -m microclimate <команда>."""
from __future__ import annotations

import argparse

from .controllers import make_controller
from .disturbances import SCENARIOS
from .experiments import plot_comparison, run_all
from .simulation import simulate


def main(argv=None):
    ap = argparse.ArgumentParser(prog="microclimate", description="Интеллектуальная система управления микроклиматом")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("simulate", help="один эксперимент")
    s.add_argument("--scenario", choices=list(SCENARIOS), default="winter")
    s.add_argument("--controller", choices=["onoff", "pid", "intelligent"], default="intelligent")
    s.add_argument("--hours", type=float, default=24.0)
    s.add_argument("--csv", help="сохранить протокол в CSV")
    s.add_argument("--plot", help="сохранить график в PNG")
    e = sub.add_parser("experiments", help="все эксперименты E1-E5 с графиками и таблицами")
    e.add_argument("--out", default="docs")
    e.add_argument("--quick", action="store_true", help="уменьшенная сетка настройки")
    h = sub.add_parser("hil", help="полунатурное моделирование с контроллером Arduino по Serial")
    h.add_argument("--port", required=True)
    h.add_argument("--scenario", choices=list(SCENARIOS), default="winter")
    h.add_argument("--speed", type=float, default=60.0, help="ускорение модельного времени")
    args = ap.parse_args(argv)

    if args.cmd == "simulate":
        sc = SCENARIOS[args.scenario](duration_h=args.hours)
        res = simulate(sc, make_controller(args.controller, sc))
        for k, v in res.metrics.items():
            print(f"{k:24s} {v:.3f}" if isinstance(v, float) else f"{k:24s} {v}")
        for t, msg in res.events:
            print(f"[{t / 3600:6.2f} ч] {msg}")
        if args.csv:
            res.to_csv(args.csv)
        if args.plot:
            plot_comparison({args.controller: res}, args.plot, f"{sc.name}, {args.controller}")
    elif args.cmd == "experiments":
        rep = run_all(args.out, quick=args.quick)
        print("Готово:", ", ".join(rep), "->", args.out)
    elif args.cmd == "hil":
        from .hil import run_hil
        run_hil(args.port, SCENARIOS[args.scenario](), speed=args.speed)


if __name__ == "__main__":
    main()
