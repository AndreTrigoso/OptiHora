#include "solver.hpp"

#include <algorithm>
#include <cassert>
#include <cmath>
#include <iostream>
#include <set>
#include <unordered_map>
#include <vector>

using namespace optihora;

namespace {

// Helper para crear un bloque horario: day (0=Lun..5=Sab), start_hour (ej. 8.5 = 08:30), end_hour (ej. 10.5 = 10:30)
WeekMask make_block(int day, double start_hour, double end_hour) {
    WeekMask m = {0, 0, 0, 0, 0, 0};
    int s = static_cast<int>(std::round((start_hour - 7.0) * 2.0));
    int e = static_cast<int>(std::round((end_hour - 7.0) * 2.0));
    m[day] = make_day_mask(s, e);
    return m;
}

WeekMask combine(std::initializer_list<WeekMask> masks) {
    WeekMask acc = {0, 0, 0, 0, 0, 0};
    for (const auto& m : masks) {
        acc = merge_masks(acc, m);
    }
    return acc;
}

void assert_no_overlaps_and_respects_blocked(
    const SolverInput& input,
    const ScheduleSolution& sol
) {
    std::unordered_map<std::string, const Section*> sec_map;
    size_t expected_courses = 0;
    for (const auto& c : input.courses) {
        if (!c.active) continue;
        ++expected_courses;
        for (const auto& s : c.sections) {
            sec_map[s.id] = &s;
        }
    }

    assert(sol.section_ids.size() == expected_courses);

    WeekMask acc = {0, 0, 0, 0, 0, 0};
    std::set<std::string> covered_courses;
    for (const auto& sid : sol.section_ids) {
        assert(sec_map.count(sid) == 1);
        const Section* sec = sec_map[sid];
        // 0 cruces con blocked_mask
        assert(!has_conflict(sec->mask, input.blocked_mask));
        // 0 cruces entre secciones
        assert(!has_conflict(acc, sec->mask));
        acc = merge_masks(acc, sec->mask);
        covered_courses.insert(sec->course_id);
    }
    assert(covered_courses.size() == expected_courses);
}

void test_top3_distinct_and_zero_overlaps() {
    std::cout << "[TEST 1] Top 3 soluciones distintas, 0 cruces y poda B&B... ";

    SolverInput input;
    input.weights = {8.0, 8.0, 6.0, 6.0, 7.0};

    // Curso 1: 3 secciones
    Course c1{"C1", "Algoritmos", true, {
        {"C1-A", "C1", "A", "Prof. Uno", 4.8, "Presencial", combine({make_block(0, 9.0, 11.0), make_block(2, 9.0, 11.0)})},
        {"C1-B", "C1", "B", "Prof. Dos", 3.5, "Presencial", combine({make_block(0, 7.0, 9.0), make_block(2, 7.0, 9.0)})},
        {"C1-C", "C1", "C", "Prof. Tres", 4.2, "Virtual", combine({make_block(1, 14.0, 16.0), make_block(3, 14.0, 16.0)})}
    }};

    // Curso 2: 3 secciones (con cruces parciales contra C1)
    Course c2{"C2", "Bases de Datos", true, {
        {"C2-A", "C2", "A", "Prof. Cuatro", 4.9, "Presencial", combine({make_block(0, 9.0, 11.0), make_block(2, 9.0, 11.0)})}, // choca con C1-A
        {"C2-B", "C2", "B", "Prof. Cinco", 4.5, "Presencial", combine({make_block(0, 11.0, 13.0), make_block(2, 11.0, 13.0)})}, // pegado a C1-A (0 huecos!)
        {"C2-C", "C2", "C", "Prof. Seis", 3.9, "Virtual", combine({make_block(4, 10.0, 12.0), make_block(5, 10.0, 12.0)})}
    }};

    // Curso 3: 3 secciones
    Course c3{"C3", "Sistemas Operativos", true, {
        {"C3-A", "C3", "A", "Prof. Siete", 4.7, "Presencial", combine({make_block(0, 13.0, 15.0), make_block(2, 13.0, 15.0)})}, // todo en Lun/Mie -> 4 dias libres!
        {"C3-B", "C3", "B", "Prof. Ocho", 4.1, "Presencial", combine({make_block(1, 10.0, 12.0), make_block(3, 10.0, 12.0)})},
        {"C3-C", "C3", "C", "Prof. Nueve", 3.2, "Presencial", combine({make_block(0, 19.0, 21.0), make_block(2, 19.0, 21.0)})}
    }};

    input.courses = {c1, c2, c3};

    SolverResult res = solve_schedule(input);
    assert(res.status == "ok");
    assert(res.solutions.size() == 3);
    assert(res.combinations_evaluated > 0);

    // Verificar orden descendente de score, 0 cruces y unicidad
    std::set<std::vector<std::string>> seen;
    for (size_t i = 0; i < res.solutions.size(); ++i) {
        const auto& sol = res.solutions[i];
        assert(sol.rank == static_cast<int>(i + 1));
        assert_no_overlaps_and_respects_blocked(input, sol);
        if (i > 0) {
            assert(res.solutions[i - 1].score >= sol.score - 1e-9);
        }
        std::vector<std::string> sorted_ids = sol.section_ids;
        std::sort(sorted_ids.begin(), sorted_ids.end());
        assert(seen.insert(sorted_ids).second);
    }

    // La opción #1 debe ser C1-A + C2-B + C3-A (4 días libres, 0 huecos, rating ~4.67, 0 early/late)
    std::vector<std::string> best_sorted = res.solutions[0].section_ids;
    std::sort(best_sorted.begin(), best_sorted.end());
    std::vector<std::string> expected_best = {"C1-A", "C2-B", "C3-A"};
    assert(best_sorted == expected_best);
    assert(res.solutions[0].free_days == 4);
    assert(std::abs(res.solutions[0].total_gap_hours) < 1e-6);

    std::cout << "OK (eval=" << res.combinations_evaluated
              << ", pruned=" << res.branches_pruned
              << ", time=" << res.execution_time_ms << " ms)\n";
}

void test_blocked_mask_respected() {
    std::cout << "[TEST 2] Respeto estricto a blocked_mask... ";

    SolverInput input;
    input.weights = {5.0, 5.0, 5.0, 5.0, 10.0};
    // Bloquear Lunes 09:00-11:00 => impide elegir C1-A aunque tenga mejor profesor
    input.blocked_mask = make_block(0, 9.0, 11.0);

    Course c1{"C1", "Cálculo", true, {
        {"C1-A", "C1", "A", "Dr. Top", 5.0, "Presencial", make_block(0, 9.0, 11.0)},
        {"C1-B", "C1", "B", "Prof. Alternativo", 3.8, "Presencial", make_block(1, 10.0, 12.0)}
    }};
    Course c2{"C2", "Física", true, {
        {"C2-A", "C2", "A", "Prof. Física", 4.4, "Presencial", make_block(2, 10.0, 12.0)}
    }};

    input.courses = {c1, c2};

    SolverResult res = solve_schedule(input);
    assert(res.status == "ok");
    assert(res.solutions.size() == 1);
    assert_no_overlaps_and_respects_blocked(input, res.solutions[0]);

    // C1-A no puede estar presente
    for (const auto& id : res.solutions[0].section_ids) {
        assert(id != "C1-A");
    }

    std::cout << "OK\n";
}

void test_infeasible_schedule() {
    std::cout << "[TEST 3] Manejo de casos infactibles (cruces y blocked_mask)... ";

    // Caso A: Dos cursos obligatorios ocupan exactamente la misma franja
    {
        SolverInput input;
        Course c1{"C1", "Curso A", true, {
            {"C1-A", "C1", "A", "P1", 4.0, "Presencial", make_block(0, 10.0, 12.0)}
        }};
        Course c2{"C2", "Curso B", true, {
            {"C2-A", "C2", "A", "P2", 4.0, "Presencial", make_block(0, 11.0, 13.0)} // choca 11-12
        }};
        input.courses = {c1, c2};

        SolverResult res = solve_schedule(input);
        assert(res.status == "infeasible");
        assert(res.solutions.empty());
        assert(res.branches_pruned >= 1);
    }

    // Caso B: blocked_mask bloquea todas las secciones de un curso activo
    {
        SolverInput input;
        input.blocked_mask = combine({make_block(0, 8.0, 12.0), make_block(1, 8.0, 12.0)});
        Course c1{"C1", "Curso Bloqueado", true, {
            {"C1-A", "C1", "A", "P1", 4.0, "Presencial", make_block(0, 9.0, 11.0)},
            {"C1-B", "C1", "B", "P2", 4.0, "Presencial", make_block(1, 9.0, 11.0)}
        }};
        input.courses = {c1};

        SolverResult res = solve_schedule(input);
        assert(res.status == "infeasible");
        assert(res.solutions.empty());
    }

    std::cout << "OK\n";
}

void test_inactive_courses_and_json_interface() {
    std::cout << "[TEST 4] Cursos inactivos e interfaz JSON (embind)... ";

    const std::string payload = R"({
        "courses": [
            {
                "id": "MAT101",
                "name": "Cálculo Multivariable",
                "active": true,
                "sections": [
                    {"id": "MAT-1", "code": "01", "professor": "Dra. Peña", "professor_rating": 4.9, "modality": "Presencial", "mask": [240, 0, 240, 0, 0, 0]},
                    {"id": "MAT-2", "code": "02", "professor": "Prof. Núñez", "professor_rating": 3.7, "modality": "Virtual", "mask": [0, 240, 0, 240, 0, 0]}
                ]
            },
            {
                "id": "INF202",
                "name": "Arquitectura de Computadoras",
                "active": true,
                "sections": [
                    {"id": "INF-1", "code": "01", "professor": "Dr. Gómez", "professor_rating": 4.6, "modality": "Presencial", "mask": [3840, 0, 3840, 0, 0, 0]},
                    {"id": "INF-2", "code": "02", "professor": "Ing. Ríos", "professor_rating": 4.0, "modality": "Presencial", "mask": [240, 0, 240, 0, 0, 0]}
                ]
            },
            {
                "id": "OPT999",
                "name": "Curso Inactivo Con Cruce",
                "active": false,
                "sections": [
                    {"id": "OPT-1", "code": "01", "professor": "Nadie", "professor_rating": 1.0, "modality": "Presencial", "mask": [1073741823, 1073741823, 1073741823, 1073741823, 1073741823, 1073741823]}
                ]
            }
        ],
        "blocked_mask": [0, 0, 0, 0, 0, 0],
        "weights": {
            "weight_min_gaps": 9,
            "weight_free_days": 8,
            "weight_no_early": 7,
            "weight_no_late": 5,
            "weight_professor": 8
        }
    })";

    const std::string output_json = solve_schedule_json(payload);
    assert(output_json.find("\"status\":\"ok\"") != std::string::npos);
    assert(output_json.find("\"solutions\":[") != std::string::npos);
    assert(output_json.find("\"MAT-1\"") != std::string::npos);
    assert(output_json.find("\"INF-1\"") != std::string::npos);
    assert(output_json.find("\"OPT-1\"") == std::string::npos);

    std::cout << "OK\n";
}

void test_benchmark_6_courses() {
    std::cout << "[TEST 5] Benchmark realista 6 cursos x 5 secciones... ";

    SolverInput input;
    input.weights = {8.0, 9.0, 7.0, 6.0, 8.0};

    // Generar 6 cursos con 5 secciones cada uno (15,625 combinaciones teóricas)
    for (int c = 0; c < 6; ++c) {
        Course course;
        course.id = "CUR" + std::to_string(c + 1);
        course.name = "Curso " + std::to_string(c + 1);
        course.active = true;
        for (int s = 0; s < 5; ++s) {
            Section sec;
            sec.id = course.id + "-S" + std::to_string(s + 1);
            sec.course_id = course.id;
            sec.code = "S" + std::to_string(s + 1);
            sec.professor = "Prof " + sec.id;
            sec.professor_rating = 3.0 + ((c * 3 + s * 7) % 21) * 0.1;
            int day1 = (c + s) % 5;
            int day2 = (day1 + 2) % 6;
            double start = 7.0 + ((c * 2 + s * 3) % 12);
            sec.mask = combine({make_block(day1, start, start + 2.0), make_block(day2, start, start + 2.0)});
            course.sections.push_back(sec);
        }
        input.courses.push_back(course);
    }

    SolverResult res = solve_schedule(input);
    assert(res.status == "ok");
    assert(res.solutions.size() == 3);
    for (const auto& sol : res.solutions) {
        assert_no_overlaps_and_respects_blocked(input, sol);
    }

    std::cout << "OK (eval=" << res.combinations_evaluated
              << ", pruned=" << res.branches_pruned
              << ", time=" << res.execution_time_ms << " ms)\n";
}

} // namespace

int main() {
    std::cout << "=== OptiHora C++17 Solver Test Suite ===\n";
    test_top3_distinct_and_zero_overlaps();
    test_blocked_mask_respected();
    test_infeasible_schedule();
    test_inactive_courses_and_json_interface();
    test_benchmark_6_courses();
    std::cout << "=== TODAS LAS PRUEBAS PASARON EXITOSAMENTE ===\n";
    return 0;
}
