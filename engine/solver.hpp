#pragma once

#include <array>
#include <cstdint>
#include <string>
#include <vector>

namespace optihora {

constexpr int NUM_DAYS = 6;   // Lunes = 0 .. Sábado = 5
constexpr int NUM_SLOTS = 30; // 07:00 .. 22:00 en bloques de 30 min (bits 0..29)

// Bits 0..3 => 07:00..09:00 (antes de las 09:00 AM)
constexpr uint32_t EARLY_MASK = 0x0000000Fu;
// Bits 24..29 => 19:00..22:00 (después de las 07:00 PM)
constexpr uint32_t LATE_MASK = 0x3F000000u;
// Bits válidos 0..29
constexpr uint32_t VALID_DAY_MASK = 0x3FFFFFFFu;

using WeekMask = std::array<uint32_t, NUM_DAYS>;

struct Section {
    std::string id;
    std::string course_id;
    std::string code;
    std::string professor;
    double professor_rating = 3.0; // 1.0 - 5.0
    std::string modality = "Presencial";
    WeekMask mask = {0, 0, 0, 0, 0, 0};
};

struct Course {
    std::string id;
    std::string name;
    bool active = true;
    std::vector<Section> sections;
};

struct Weights {
    double weight_min_gaps = 5.0;   // 0 - 10
    double weight_free_days = 5.0;  // 0 - 10
    double weight_no_early = 5.0;   // 0 - 10
    double weight_no_late = 5.0;    // 0 - 10
    double weight_professor = 5.0;  // 0 - 10
};

struct SolverInput {
    std::vector<Course> courses;
    WeekMask blocked_mask = {0, 0, 0, 0, 0, 0};
    Weights weights;
};

struct ScheduleSolution {
    int rank = 0;
    double score = 0.0;
    int free_days = 0;
    double total_gap_hours = 0.0;
    double early_hours = 0.0;
    double late_hours = 0.0;
    double avg_professor_rating = 0.0;
    std::vector<std::string> section_ids;
};

struct SolverResult {
    std::string status = "ok"; // "ok", "infeasible", "empty", "error"
    std::string error_message;
    uint64_t combinations_evaluated = 0;
    uint64_t branches_pruned = 0;
    double execution_time_ms = 0.0;
    std::vector<ScheduleSolution> solutions; // Top 3 soluciones óptimas distintas
};

// Operaciones O(1) con bitmasks
inline bool has_conflict(const WeekMask& a, const WeekMask& b) noexcept {
    return ((a[0] & b[0]) | (a[1] & b[1]) | (a[2] & b[2]) |
            (a[3] & b[3]) | (a[4] & b[4]) | (a[5] & b[5])) != 0u;
}

inline WeekMask merge_masks(const WeekMask& a, const WeekMask& b) noexcept {
    return {
        a[0] | b[0],
        a[1] | b[1],
        a[2] | b[2],
        a[3] | b[3],
        a[4] | b[4],
        a[5] | b[5]
    };
}

// Utilidad para construir una máscara de día a partir de un rango horario [start_slot, end_slot)
inline uint32_t make_day_mask(int start_slot, int end_slot) noexcept {
    if (start_slot < 0) start_slot = 0;
    if (end_slot > NUM_SLOTS) end_slot = NUM_SLOTS;
    if (start_slot >= end_slot) return 0u;
    uint32_t mask = 0u;
    for (int s = start_slot; s < end_slot; ++s) {
        mask |= (1u << s);
    }
    return mask;
}

// Motor principal Branch & Bound con heurística MRV
SolverResult solve_schedule(const SolverInput& input);

// Interfaz JSON ligera usada por los bindings Emscripten y pruebas
std::string solve_schedule_json(const std::string& input_json);

} // namespace optihora
