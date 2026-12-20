#include "solver.hpp"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cctype>
#include <iomanip>
#include <limits>
#include <map>
#include <sstream>
#include <stdexcept>
#include <variant>

namespace optihora {

namespace {

// ---------------------------------------------------------------------------
// Operaciones rápidas de bits (portables C++17 + intrínsecos GCC/Clang)
// ---------------------------------------------------------------------------
inline int popcount32(uint32_t x) noexcept {
#if defined(__GNUC__) || defined(__clang__)
    return __builtin_popcount(x);
#else
    x = x - ((x >> 1) & 0x55555555u);
    x = (x & 0x33333333u) + ((x >> 2) & 0x33333333u);
    return static_cast<int>((((x + (x >> 4)) & 0x0F0F0F0Fu) * 0x01010101u) >> 24);
#endif
}

inline int ctz32(uint32_t x) noexcept {
#if defined(__GNUC__) || defined(__clang__)
    return __builtin_ctz(x);
#else
    int n = 0;
    while ((x & 1u) == 0u) {
        x >>= 1;
        ++n;
    }
    return n;
#endif
}

inline int clz32(uint32_t x) noexcept {
#if defined(__GNUC__) || defined(__clang__)
    return __builtin_clz(x);
#else
    int n = 0;
    for (int i = 31; i >= 0; --i) {
        if ((x & (1u << i)) != 0u) break;
        ++n;
    }
    return n;
#endif
}

inline int count_early_slots(const WeekMask& m) noexcept {
    int total = 0;
    for (int d = 0; d < NUM_DAYS; ++d) {
        total += popcount32(m[d] & EARLY_MASK);
    }
    return total;
}

inline int count_late_slots(const WeekMask& m) noexcept {
    int total = 0;
    for (int d = 0; d < NUM_DAYS; ++d) {
        total += popcount32(m[d] & LATE_MASK);
    }
    return total;
}

inline int count_free_days(const WeekMask& m) noexcept {
    int free_d = 0;
    for (int d = 0; d < NUM_DAYS; ++d) {
        if (m[d] == 0u) ++free_d;
    }
    return free_d;
}

inline double compute_gap_hours(const WeekMask& m) noexcept {
    int total_gap_slots = 0;
    for (int d = 0; d < NUM_DAYS; ++d) {
        uint32_t day = m[d];
        if (day == 0u) continue;
        int first_bit = ctz32(day);
        int last_bit = 31 - clz32(day);
        int span = last_bit - first_bit + 1;
        int class_slots = popcount32(day);
        total_gap_slots += (span - class_slots);
    }
    return static_cast<double>(total_gap_slots) * 0.5;
}

inline double clamp_weight(double w) noexcept {
    if (w < 0.0) return 0.0;
    if (w > 10.0) return 10.0;
    return w;
}

inline double clamp_rating(double r) noexcept {
    if (r < 1.0) return 1.0;
    if (r > 5.0) return 5.0;
    return r;
}

inline double compute_score(
    const Weights& w,
    int free_days,
    double total_gap_hours,
    double early_hours,
    double late_hours,
    double avg_rating
) noexcept {
    return 100.0
        + w.weight_free_days * (static_cast<double>(free_days) * 15.0)
        + w.weight_professor * (avg_rating * 12.0)
        - w.weight_min_gaps * (total_gap_hours * 5.0)
        - w.weight_no_early * (early_hours * 4.0)
        - w.weight_no_late * (late_hours * 4.0);
}

struct PreparedSection {
    std::string id;
    double rating = 3.0;
    WeekMask mask = {0, 0, 0, 0, 0, 0};
    int early_slots = 0;
    int late_slots = 0;
    double heuristic_score = 0.0;
};

struct PreparedCourse {
    std::string id;
    std::vector<PreparedSection> sections;
    double max_rating = 1.0;
    int min_early_slots = 0;
    int min_late_slots = 0;
};

// ---------------------------------------------------------------------------
// Parser y serializador JSON ligero (sin dependencias externas)
// ---------------------------------------------------------------------------
struct JsonValue {
    using Object = std::map<std::string, JsonValue>;
    using Array = std::vector<JsonValue>;
    using Variant = std::variant<std::nullptr_t, bool, double, std::string, Array, Object>;

    Variant data = nullptr;

    bool is_object() const { return std::holds_alternative<Object>(data); }
    bool is_array() const { return std::holds_alternative<Array>(data); }
    bool is_string() const { return std::holds_alternative<std::string>(data); }
    bool is_number() const { return std::holds_alternative<double>(data); }
    bool is_bool() const { return std::holds_alternative<bool>(data); }

    const Object& as_object() const { return std::get<Object>(data); }
    const Array& as_array() const { return std::get<Array>(data); }
    const std::string& as_string() const { return std::get<std::string>(data); }
    double as_number() const { return std::get<double>(data); }
    bool as_bool() const { return std::get<bool>(data); }

    const JsonValue* get(const std::string& key) const {
        if (!is_object()) return nullptr;
        const auto& obj = as_object();
        auto it = obj.find(key);
        return (it != obj.end()) ? &it->second : nullptr;
    }
};

class JsonParser {
public:
    explicit JsonParser(const std::string& src) : s_(src), pos_(0) {}

    JsonValue parse() {
        skip_ws();
        JsonValue val = parse_value();
        skip_ws();
        if (pos_ != s_.size()) {
            throw std::runtime_error("Caracteres inesperados al final del JSON");
        }
        return val;
    }

private:
    const std::string& s_;
    size_t pos_;

    void skip_ws() {
        while (pos_ < s_.size() && std::isspace(static_cast<unsigned char>(s_[pos_]))) {
            ++pos_;
        }
    }

    char peek() const {
        if (pos_ >= s_.size()) throw std::runtime_error("Fin inesperado del JSON");
        return s_[pos_];
    }

    JsonValue parse_value() {
        skip_ws();
        char c = peek();
        if (c == '{') return parse_object();
        if (c == '[') return parse_array();
        if (c == '"') return JsonValue{parse_string()};
        if (c == 't' || c == 'f') return parse_bool();
        if (c == 'n') return parse_null();
        if (c == '-' || std::isdigit(static_cast<unsigned char>(c))) return parse_number();
        throw std::runtime_error(std::string("Token JSON inválido: ") + c);
    }

    JsonValue parse_object() {
        ++pos_; // '{'
        JsonValue::Object obj;
        skip_ws();
        if (peek() == '}') {
            ++pos_;
            return JsonValue{std::move(obj)};
        }
        while (true) {
            skip_ws();
            if (peek() != '"') throw std::runtime_error("Se esperaba una clave de texto en objeto JSON");
            std::string key = parse_string();
            skip_ws();
            if (peek() != ':') throw std::runtime_error("Se esperaba ':' en objeto JSON");
            ++pos_;
            obj[std::move(key)] = parse_value();
            skip_ws();
            char c = peek();
            if (c == '}') {
                ++pos_;
                break;
            }
            if (c != ',') throw std::runtime_error("Se esperaba ',' o '}' en objeto JSON");
            ++pos_;
        }
        return JsonValue{std::move(obj)};
    }

    JsonValue parse_array() {
        ++pos_; // '['
        JsonValue::Array arr;
        skip_ws();
        if (peek() == ']') {
            ++pos_;
            return JsonValue{std::move(arr)};
        }
        while (true) {
            arr.push_back(parse_value());
            skip_ws();
            char c = peek();
            if (c == ']') {
                ++pos_;
                break;
            }
            if (c != ',') throw std::runtime_error("Se esperaba ',' o ']' en arreglo JSON");
            ++pos_;
        }
        return JsonValue{std::move(arr)};
    }

    static void append_utf8(std::string& out, uint32_t cp) {
        if (cp <= 0x7Fu) {
            out.push_back(static_cast<char>(cp));
        } else if (cp <= 0x7FFu) {
            out.push_back(static_cast<char>(0xC0u | ((cp >> 6) & 0x1Fu)));
            out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
        } else if (cp <= 0xFFFFu) {
            out.push_back(static_cast<char>(0xE0u | ((cp >> 12) & 0x0Fu)));
            out.push_back(static_cast<char>(0x80u | ((cp >> 6) & 0x3Fu)));
            out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
        } else {
            out.push_back(static_cast<char>(0xF0u | ((cp >> 18) & 0x07u)));
            out.push_back(static_cast<char>(0x80u | ((cp >> 12) & 0x3Fu)));
            out.push_back(static_cast<char>(0x80u | ((cp >> 6) & 0x3Fu)));
            out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
        }
    }

    std::string parse_string() {
        ++pos_; // '"'
        std::string out;
        while (pos_ < s_.size()) {
            char c = s_[pos_++];
            if (c == '"') return out;
            if (c == '\\') {
                if (pos_ >= s_.size()) throw std::runtime_error("Escape JSON incompleto");
                char esc = s_[pos_++];
                switch (esc) {
                    case '"': out.push_back('"'); break;
                    case '\\': out.push_back('\\'); break;
                    case '/': out.push_back('/'); break;
                    case 'b': out.push_back('\b'); break;
                    case 'f': out.push_back('\f'); break;
                    case 'n': out.push_back('\n'); break;
                    case 'r': out.push_back('\r'); break;
                    case 't': out.push_back('\t'); break;
                    case 'u': {
                        if (pos_ + 4 > s_.size()) throw std::runtime_error("Escape \\u incompleto");
                        uint32_t cp = static_cast<uint32_t>(std::stoul(s_.substr(pos_, 4), nullptr, 16));
                        pos_ += 4;
                        append_utf8(out, cp);
                        break;
                    }
                    default:
                        out.push_back(esc);
                        break;
                }
            } else {
                out.push_back(c);
            }
        }
        throw std::runtime_error("Cadena JSON sin cerrar");
    }

    JsonValue parse_bool() {
        if (s_.compare(pos_, 4, "true") == 0) {
            pos_ += 4;
            return JsonValue{true};
        }
        if (s_.compare(pos_, 5, "false") == 0) {
            pos_ += 5;
            return JsonValue{false};
        }
        throw std::runtime_error("Booleano JSON inválido");
    }

    JsonValue parse_null() {
        if (s_.compare(pos_, 4, "null") == 0) {
            pos_ += 4;
            return JsonValue{nullptr};
        }
        throw std::runtime_error("Literal null JSON inválido");
    }

    JsonValue parse_number() {
        size_t start = pos_;
        if (s_[pos_] == '-') ++pos_;
        while (pos_ < s_.size() && std::isdigit(static_cast<unsigned char>(s_[pos_]))) ++pos_;
        if (pos_ < s_.size() && s_[pos_] == '.') {
            ++pos_;
            while (pos_ < s_.size() && std::isdigit(static_cast<unsigned char>(s_[pos_]))) ++pos_;
        }
        if (pos_ < s_.size() && (s_[pos_] == 'e' || s_[pos_] == 'E')) {
            ++pos_;
            if (pos_ < s_.size() && (s_[pos_] == '+' || s_[pos_] == '-')) ++pos_;
            while (pos_ < s_.size() && std::isdigit(static_cast<unsigned char>(s_[pos_]))) ++pos_;
        }
        double val = std::stod(s_.substr(start, pos_ - start));
        return JsonValue{val};
    }
};

std::string json_escape(const std::string& input) {
    std::string out;
    out.reserve(input.size() + 2);
    out.push_back('"');
    for (unsigned char c : input) {
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\b': out += "\\b"; break;
            case '\f': out += "\\f"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    std::ostringstream oss;
                    oss << "\\u" << std::hex << std::setw(4) << std::setfill('0') << static_cast<int>(c);
                    out += oss.str();
                } else {
                    out.push_back(static_cast<char>(c));
                }
                break;
        }
    }
    out.push_back('"');
    return out;
}

WeekMask parse_week_mask(const JsonValue* val) {
    WeekMask mask = {0, 0, 0, 0, 0, 0};
    if (!val || !val->is_array()) return mask;
    const auto& arr = val->as_array();
    size_t limit = std::min<size_t>(arr.size(), NUM_DAYS);
    for (size_t d = 0; d < limit; ++d) {
        if (arr[d].is_number()) {
            double num = arr[d].as_number();
            if (num >= 0.0) {
                mask[d] = static_cast<uint32_t>(num) & VALID_DAY_MASK;
            }
        }
    }
    return mask;
}

} // namespace

// ---------------------------------------------------------------------------
// Motor Branch & Bound con heurística Minimum Remaining Values (MRV)
// ---------------------------------------------------------------------------
SolverResult solve_schedule(const SolverInput& input) {
    const auto t_start = std::chrono::steady_clock::now();

    SolverResult result;
    Weights w;
    w.weight_min_gaps = clamp_weight(input.weights.weight_min_gaps);
    w.weight_free_days = clamp_weight(input.weights.weight_free_days);
    w.weight_no_early = clamp_weight(input.weights.weight_no_early);
    w.weight_no_late = clamp_weight(input.weights.weight_no_late);
    w.weight_professor = clamp_weight(input.weights.weight_professor);

    WeekMask blocked = input.blocked_mask;
    for (int d = 0; d < NUM_DAYS; ++d) {
        blocked[d] &= VALID_DAY_MASK;
    }

    // 1. Filtrar cursos activos y descartar secciones que chocan con blocked_mask
    std::vector<PreparedCourse> active_courses;
    active_courses.reserve(input.courses.size());

    for (const auto& course : input.courses) {
        if (!course.active) continue;

        PreparedCourse pc;
        pc.id = course.id;
        pc.max_rating = 0.0;
        pc.min_early_slots = std::numeric_limits<int>::max();
        pc.min_late_slots = std::numeric_limits<int>::max();

        for (const auto& sec : course.sections) {
            WeekMask clean_mask = sec.mask;
            for (int d = 0; d < NUM_DAYS; ++d) {
                clean_mask[d] &= VALID_DAY_MASK;
            }
            if (has_conflict(clean_mask, blocked)) {
                ++result.branches_pruned;
                continue;
            }

            PreparedSection ps;
            ps.id = sec.id;
            ps.rating = clamp_rating(sec.professor_rating);
            ps.mask = clean_mask;
            ps.early_slots = count_early_slots(clean_mask);
            ps.late_slots = count_late_slots(clean_mask);

            // Heurística de ordenamiento intra-curso para hallar buenas cotas rápido
            ps.heuristic_score =
                w.weight_professor * ps.rating * 12.0
                - w.weight_no_early * (ps.early_slots * 0.5 * 4.0)
                - w.weight_no_late * (ps.late_slots * 0.5 * 4.0)
                - w.weight_min_gaps * (compute_gap_hours(clean_mask) * 2.0);

            pc.max_rating = std::max(pc.max_rating, ps.rating);
            pc.min_early_slots = std::min(pc.min_early_slots, ps.early_slots);
            pc.min_late_slots = std::min(pc.min_late_slots, ps.late_slots);
            pc.sections.push_back(std::move(ps));
        }

        if (pc.sections.empty()) {
            // Un curso activo no tiene ninguna sección compatible con blocked_mask
            result.status = "infeasible";
            const auto t_end = std::chrono::steady_clock::now();
            result.execution_time_ms = std::chrono::duration<double, std::milli>(t_end - t_start).count();
            return result;
        }

        // Ordenar secciones del curso de mayor a menor heurística
        std::sort(pc.sections.begin(), pc.sections.end(),
            [](const PreparedSection& a, const PreparedSection& b) {
                if (std::abs(a.heuristic_score - b.heuristic_score) > 1e-9) {
                    return a.heuristic_score > b.heuristic_score;
                }
                return a.id < b.id;
            });

        active_courses.push_back(std::move(pc));
    }

    if (active_courses.empty()) {
        result.status = "empty";
        const auto t_end = std::chrono::steady_clock::now();
        result.execution_time_ms = std::chrono::duration<double, std::milli>(t_end - t_start).count();
        return result;
    }

    // 2. Heurística Minimum Remaining Values (MRV): ordenar cursos por # de secciones ascendente
    std::sort(active_courses.begin(), active_courses.end(),
        [](const PreparedCourse& a, const PreparedCourse& b) {
            if (a.sections.size() != b.sections.size()) {
                return a.sections.size() < b.sections.size();
            }
            return a.id < b.id;
        });

    const size_t n_courses = active_courses.size();

    // 3. Precalcular cotas de sufijo admisibles para Branch & Bound
    std::vector<double> suffix_max_rating(n_courses + 1, 0.0);
    std::vector<int> suffix_min_early(n_courses + 1, 0);
    std::vector<int> suffix_min_late(n_courses + 1, 0);

    for (int i = static_cast<int>(n_courses) - 1; i >= 0; --i) {
        suffix_max_rating[i] = suffix_max_rating[i + 1] + active_courses[i].max_rating;
        suffix_min_early[i] = suffix_min_early[i + 1] + active_courses[i].min_early_slots;
        suffix_min_late[i] = suffix_min_late[i + 1] + active_courses[i].min_late_slots;
    }

    // Top 3 mejores soluciones distintas (ordenadas por score descendente)
    constexpr size_t TOP_K = 3;
    std::vector<ScheduleSolution> top_solutions;
    top_solutions.reserve(TOP_K + 1);

    std::vector<std::string> current_ids(n_courses);
    const double inv_n_courses = 1.0 / static_cast<double>(n_courses);

    auto try_insert_top_k = [&](const ScheduleSolution& cand) {
        // Verificar que la combinación de secciones sea distinta a las ya almacenadas
        std::vector<std::string> cand_sorted = cand.section_ids;
        std::sort(cand_sorted.begin(), cand_sorted.end());
        for (const auto& existing : top_solutions) {
            std::vector<std::string> ex_sorted = existing.section_ids;
            std::sort(ex_sorted.begin(), ex_sorted.end());
            if (cand_sorted == ex_sorted) {
                return;
            }
        }

        top_solutions.push_back(cand);
        std::sort(top_solutions.begin(), top_solutions.end(),
            [](const ScheduleSolution& a, const ScheduleSolution& b) {
                if (std::abs(a.score - b.score) > 1e-9) return a.score > b.score;
                if (a.free_days != b.free_days) return a.free_days > b.free_days;
                if (std::abs(a.total_gap_hours - b.total_gap_hours) > 1e-9) {
                    return a.total_gap_hours < b.total_gap_hours;
                }
                return a.avg_professor_rating > b.avg_professor_rating;
            });

        if (top_solutions.size() > TOP_K) {
            top_solutions.pop_back();
        }
    };

    // 4. Búsqueda DFS Branch & Bound
    auto dfs = [&](auto&& self,
                   size_t depth,
                   const WeekMask& current_mask,
                   double current_rating_sum,
                   int current_early_slots,
                   int current_late_slots) -> void {
        if (depth == n_courses) {
            ++result.combinations_evaluated;
            int free_days = count_free_days(current_mask);
            double gap_hours = compute_gap_hours(current_mask);
            double early_hours = static_cast<double>(current_early_slots) * 0.5;
            double late_hours = static_cast<double>(current_late_slots) * 0.5;
            double avg_rating = current_rating_sum * inv_n_courses;
            double score = compute_score(w, free_days, gap_hours, early_hours, late_hours, avg_rating);

            if (top_solutions.size() < TOP_K || score > top_solutions.back().score + 1e-9) {
                ScheduleSolution sol;
                sol.score = score;
                sol.free_days = free_days;
                sol.total_gap_hours = gap_hours;
                sol.early_hours = early_hours;
                sol.late_hours = late_hours;
                sol.avg_professor_rating = avg_rating;
                sol.section_ids = current_ids;
                try_insert_top_k(sol);
            }
            return;
        }

        // Poda Branch & Bound mediante cota superior admisible
        if (top_solutions.size() == TOP_K) {
            int max_possible_free_days = count_free_days(current_mask);
            double max_possible_avg_rating = (current_rating_sum + suffix_max_rating[depth]) * inv_n_courses;
            double min_possible_early_hours = static_cast<double>(current_early_slots + suffix_min_early[depth]) * 0.5;
            double min_possible_late_hours = static_cast<double>(current_late_slots + suffix_min_late[depth]) * 0.5;

            double upper_bound = compute_score(
                w,
                max_possible_free_days,
                0.0, // Cota inferior admisible de huecos (agregar clases puede rellenar huecos)
                min_possible_early_hours,
                min_possible_late_hours,
                max_possible_avg_rating
            );

            if (upper_bound < top_solutions.back().score - 1e-9) {
                ++result.branches_pruned;
                return;
            }
        }

        const auto& sections = active_courses[depth].sections;
        for (const auto& sec : sections) {
            // Verificación de cruce horario O(1) con bitmasks
            if (has_conflict(current_mask, sec.mask)) {
                ++result.branches_pruned;
                continue;
            }

            WeekMask next_mask = merge_masks(current_mask, sec.mask);
            current_ids[depth] = sec.id;
            self(
                self,
                depth + 1,
                next_mask,
                current_rating_sum + sec.rating,
                current_early_slots + sec.early_slots,
                current_late_slots + sec.late_slots
            );
        }
    };

    WeekMask initial_mask = {0, 0, 0, 0, 0, 0};
    dfs(dfs, 0, initial_mask, 0.0, 0, 0);

    for (size_t i = 0; i < top_solutions.size(); ++i) {
        top_solutions[i].rank = static_cast<int>(i + 1);
    }

    result.solutions = std::move(top_solutions);
    result.status = result.solutions.empty() ? "infeasible" : "ok";

    const auto t_end = std::chrono::steady_clock::now();
    result.execution_time_ms = std::chrono::duration<double, std::milli>(t_end - t_start).count();
    return result;
}

// ---------------------------------------------------------------------------
// Interfaz JSON para Emscripten / WebAssembly
// ---------------------------------------------------------------------------
std::string solve_schedule_json(const std::string& input_json) {
    try {
        JsonParser parser(input_json);
        JsonValue root = parser.parse();

        if (!root.is_object()) {
            throw std::runtime_error("El JSON raíz debe ser un objeto");
        }

        SolverInput input;
        input.blocked_mask = parse_week_mask(root.get("blocked_mask"));

        if (const JsonValue* wv = root.get("weights"); wv && wv->is_object()) {
            if (const auto* v = wv->get("weight_min_gaps"); v && v->is_number())
                input.weights.weight_min_gaps = v->as_number();
            if (const auto* v = wv->get("weight_free_days"); v && v->is_number())
                input.weights.weight_free_days = v->as_number();
            if (const auto* v = wv->get("weight_no_early"); v && v->is_number())
                input.weights.weight_no_early = v->as_number();
            if (const auto* v = wv->get("weight_no_late"); v && v->is_number())
                input.weights.weight_no_late = v->as_number();
            if (const auto* v = wv->get("weight_professor"); v && v->is_number())
                input.weights.weight_professor = v->as_number();
        }

        if (const JsonValue* cv = root.get("courses"); cv && cv->is_array()) {
            for (const auto& c_item : cv->as_array()) {
                if (!c_item.is_object()) continue;
                Course course;
                if (const auto* v = c_item.get("id"); v && v->is_string()) course.id = v->as_string();
                if (const auto* v = c_item.get("name"); v && v->is_string()) course.name = v->as_string();
                if (const auto* v = c_item.get("active"); v && v->is_bool()) course.active = v->as_bool();

                if (const auto* sv = c_item.get("sections"); sv && sv->is_array()) {
                    for (const auto& s_item : sv->as_array()) {
                        if (!s_item.is_object()) continue;
                        Section sec;
                        sec.course_id = course.id;
                        if (const auto* v = s_item.get("id"); v && v->is_string()) sec.id = v->as_string();
                        if (const auto* v = s_item.get("code"); v && v->is_string()) sec.code = v->as_string();
                        if (const auto* v = s_item.get("professor"); v && v->is_string()) sec.professor = v->as_string();
                        if (const auto* v = s_item.get("professor_rating"); v && v->is_number())
                            sec.professor_rating = v->as_number();
                        if (const auto* v = s_item.get("modality"); v && v->is_string()) sec.modality = v->as_string();
                        sec.mask = parse_week_mask(s_item.get("mask"));
                        course.sections.push_back(std::move(sec));
                    }
                }
                input.courses.push_back(std::move(course));
            }
        }

        SolverResult res = solve_schedule(input);

        std::ostringstream out;
        out << std::fixed << std::setprecision(4);
        out << "{";
        out << "\"status\":" << json_escape(res.status) << ",";
        out << "\"combinations_evaluated\":" << res.combinations_evaluated << ",";
        out << "\"branches_pruned\":" << res.branches_pruned << ",";
        out << "\"execution_time_ms\":" << res.execution_time_ms << ",";
        out << "\"solutions\":[";
        for (size_t i = 0; i < res.solutions.size(); ++i) {
            const auto& sol = res.solutions[i];
            if (i > 0) out << ",";
            out << "{";
            out << "\"rank\":" << sol.rank << ",";
            out << "\"score\":" << sol.score << ",";
            out << "\"free_days\":" << sol.free_days << ",";
            out << "\"total_gap_hours\":" << sol.total_gap_hours << ",";
            out << "\"early_hours\":" << sol.early_hours << ",";
            out << "\"late_hours\":" << sol.late_hours << ",";
            out << "\"avg_professor_rating\":" << sol.avg_professor_rating << ",";
            out << "\"section_ids\":[";
            for (size_t j = 0; j < sol.section_ids.size(); ++j) {
                if (j > 0) out << ",";
                out << json_escape(sol.section_ids[j]);
            }
            out << "]}";
        }
        out << "]}";
        return out.str();
    } catch (const std::exception& ex) {
        std::ostringstream out;
        out << "{\"status\":\"error\",\"error_message\":" << json_escape(ex.what())
            << ",\"combinations_evaluated\":0,\"branches_pruned\":0,\"execution_time_ms\":0,\"solutions\":[]}";
        return out.str();
    }
}

} // namespace optihora
