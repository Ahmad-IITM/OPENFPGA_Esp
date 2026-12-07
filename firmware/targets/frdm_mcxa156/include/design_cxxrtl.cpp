#include <cxxrtl/cxxrtl.h>

#if defined(CXXRTL_INCLUDE_CAPI_IMPL) || \
    defined(CXXRTL_INCLUDE_VCD_CAPI_IMPL)
#include <cxxrtl/capi/cxxrtl_capi.cc>
#endif

#if defined(CXXRTL_INCLUDE_VCD_CAPI_IMPL)
#include <cxxrtl/capi/cxxrtl_capi_vcd.cc>
#endif

using namespace cxxrtl_yosys;

namespace cxxrtl_design {

// \top: 1
// \src: D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:1.1-30.10
struct p_testcode : public module {
	// \src: D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:10.10-10.20
	value<1> p_start__rise;
	// \init: 0
	// \src: D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:9.9-9.16
	wire<1> p_start__d;
	// \init: 0
	// \src: D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:6.23-6.32
	/*output*/ wire<4> p_cycle__cnt;
	// \init: 1
	// \src: D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:5.23-5.27
	/*output*/ wire<1> p_done;
	// \init: 0
	// \src: D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:4.23-4.27
	/*output*/ wire<1> p_busy;
	// \src: D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:3.23-3.28
	/*input*/ value<1> p_start;
	// \src: D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:2.23-2.29
	/*input*/ value<1> p_sysclk;
	value<1> prev_p_sysclk;
	bool posedge_p_sysclk() const {
		return !prev_p_sysclk.slice<0>().val() && p_sysclk.slice<0>().val();
	}
	p_testcode(interior) {}
	p_testcode() {
		reset();
	};

	void reset() override;

	bool eval(performer *performer = nullptr) override;

	template<class ObserverT>
	bool commit(ObserverT &observer) {
		bool changed = false;
		if (p_start__d.commit(observer)) changed = true;
		if (p_cycle__cnt.commit(observer)) changed = true;
		if (p_done.commit(observer)) changed = true;
		if (p_busy.commit(observer)) changed = true;
		prev_p_sysclk = p_sysclk;
		return changed;
	}

	bool commit() override {
		observer observer;
		return commit<>(observer);
	}

	void debug_eval();

	void debug_info(debug_items *items, debug_scopes *scopes, std::string path, metadata_map &&cell_attrs = {}) override;
}; // struct p_testcode

void p_testcode::reset() {
	p_start__d = wire<1>{0u};
	p_cycle__cnt = wire<4>{0u};
	p_done = wire<1>{0x1u};
	p_busy = wire<1>{0u};
}

bool p_testcode::eval(performer *performer) {
	bool converged = true;
	bool posedge_p_sysclk = this->posedge_p_sysclk();
	// \src: D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:20.17-20.35
	value<1> i_D_3a__2f_OpenFPGA_2d_Projects_2f_Git__benchmarking_2f_build_2f_testcode_2e_sv_3a_20_24_eq_24_6__Y;
	// \src: D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:15.13-15.32
	value<1> i_D_3a__2f_OpenFPGA_2d_Projects_2f_Git__benchmarking_2f_build_2f_testcode_2e_sv_3a_15_24_logic__and_24_5__Y;
	// \src: D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:20.17-20.35
	// cell $D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:20$eq$6
	i_D_3a__2f_OpenFPGA_2d_Projects_2f_Git__benchmarking_2f_build_2f_testcode_2e_sv_3a_20_24_eq_24_6__Y = eq_uu<1>(p_cycle__cnt.curr, value<4>{0xau});
	// cells $D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:10$and$2 $D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:10$not$1
	p_start__rise = and_uu<1>(p_start, not_u<1>(p_start__d.curr));
	// cells $D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:15$logic_and$5 $D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:15$logic_not$4
	i_D_3a__2f_OpenFPGA_2d_Projects_2f_Git__benchmarking_2f_build_2f_testcode_2e_sv_3a_15_24_logic__and_24_5__Y = logic_and<1>(p_start__rise, logic_not<1>(p_busy.curr));
	// \src: D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:12.5-28.8
	// cell $procdff$39
	if (posedge_p_sysclk) {
		p_start__d.next = p_start;
	}
	// cells $auto$ff.cc:337:slice$46 $procmux$13 $D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:25$add$7
	if (posedge_p_sysclk) {
		if (p_busy.curr == value<1> {1u}) {
			p_cycle__cnt.next = (i_D_3a__2f_OpenFPGA_2d_Projects_2f_Git__benchmarking_2f_build_2f_testcode_2e_sv_3a_20_24_eq_24_6__Y ? value<4>{0u} : add_uu<4>(p_cycle__cnt.curr, value<4>{0x1u}));
		}
		if (i_D_3a__2f_OpenFPGA_2d_Projects_2f_Git__benchmarking_2f_build_2f_testcode_2e_sv_3a_15_24_logic__and_24_5__Y == value<1> {1u}) {
			p_cycle__cnt.next = value<4>{0x1u};
		}
	}
	// cells $auto$ff.cc:337:slice$42 $auto$simple.cc:231:make_patterns_logic$44
	if (posedge_p_sysclk) {
		if (reduce_and<1>(i_D_3a__2f_OpenFPGA_2d_Projects_2f_Git__benchmarking_2f_build_2f_testcode_2e_sv_3a_20_24_eq_24_6__Y.concat(p_busy.curr).val()) == value<1> {1u}) {
			p_done.next = value<1>{0x1u};
		}
		if (i_D_3a__2f_OpenFPGA_2d_Projects_2f_Git__benchmarking_2f_build_2f_testcode_2e_sv_3a_15_24_logic__and_24_5__Y == value<1> {1u}) {
			p_done.next = value<1>{0u};
		}
	}
	// cells $auto$ff.cc:337:slice$40 $procmux$31 $procmux$29
	if (posedge_p_sysclk) {
		p_busy.next = (p_busy.curr ? (i_D_3a__2f_OpenFPGA_2d_Projects_2f_Git__benchmarking_2f_build_2f_testcode_2e_sv_3a_20_24_eq_24_6__Y ? value<1>{0u} : value<1>{0x1u}) : value<1>{0u});
		if (i_D_3a__2f_OpenFPGA_2d_Projects_2f_Git__benchmarking_2f_build_2f_testcode_2e_sv_3a_15_24_logic__and_24_5__Y == value<1> {1u}) {
			p_busy.next = value<1>{0x1u};
		}
	}
	return converged;
}

void p_testcode::debug_eval() {
}

CXXRTL_EXTREMELY_COLD
void p_testcode::debug_info(debug_items *items, debug_scopes *scopes, std::string path, metadata_map &&cell_attrs) {
	assert(path.empty() || path[path.size() - 1] == ' ');
	if (scopes) {
		scopes->add(path.empty() ? path : path.substr(0, path.size() - 1), "testcode", metadata_map({
			{ "top", UINT64_C(1) },
			{ "src", "D:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:1.1-30.10" },
		}), std::move(cell_attrs));
	}
	if (items) {
		items->add(path, "start_rise", "src\000sD:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:10.10-10.20\000", p_start__rise, 0, debug_item::DRIVEN_COMB);
		items->add(path, "start_d", "init\000u\000\000\000\000\000\000\000\000src\000sD:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:9.9-9.16\000", p_start__d, 0, debug_item::DRIVEN_SYNC);
		items->add(path, "cycle_cnt", "init\000u\000\000\000\000\000\000\000\000src\000sD:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:6.23-6.32\000", p_cycle__cnt, 0, debug_item::OUTPUT|debug_item::DRIVEN_SYNC);
		items->add(path, "done", "init\000u\000\000\000\000\000\000\000\001src\000sD:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:5.23-5.27\000", p_done, 0, debug_item::OUTPUT|debug_item::DRIVEN_SYNC);
		items->add(path, "busy", "init\000u\000\000\000\000\000\000\000\000src\000sD:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:4.23-4.27\000", p_busy, 0, debug_item::OUTPUT|debug_item::DRIVEN_SYNC);
		items->add(path, "start", "src\000sD:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:3.23-3.28\000", p_start, 0, debug_item::INPUT|debug_item::UNDRIVEN);
		items->add(path, "sysclk", "src\000sD:/OpenFPGA-Projects/Git_benchmarking/build/testcode.sv:2.23-2.29\000", p_sysclk, 0, debug_item::INPUT|debug_item::UNDRIVEN);
	}
}

} // namespace cxxrtl_design

extern "C"
cxxrtl_toplevel cxxrtl_design_create() {
	return new _cxxrtl_toplevel { std::unique_ptr<cxxrtl_design::p_testcode>(new cxxrtl_design::p_testcode) };
}
