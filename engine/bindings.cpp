#include <emscripten/bind.h>
#include "solver.hpp"

using namespace emscripten;

EMSCRIPTEN_BINDINGS(optihora_engine_module) {
    function("solve_schedule_json", &optihora::solve_schedule_json);
}
