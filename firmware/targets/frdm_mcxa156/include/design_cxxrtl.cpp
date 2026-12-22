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
// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:6.1-239.10
struct p_rv32__top : public module {
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8
	wire<32> i_0_24_memwr_24__5c_imem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_216_24_551__EN_5b_31_3a_0_5d__24_624;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8
	wire<32> i_4_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_656;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8
	wire<32> i_3_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_653;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8
	wire<32> i_3_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_650;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8
	wire<32> i_5_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_667;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8
	wire<32> i_2_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_645;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8
	wire<32> i_2_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_642;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8
	wire<32> i_5_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_664;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8
	wire<32> i_4_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_659;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8
	wire<32> i_0_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_630;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8
	wire<32> i_0_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_627;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:209.17-209.24
	value<32> p_next__pc;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:93.17-93.27
	value<32> p_dmem__rdata;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:92.17-92.22
	value<5> p_shamt;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:90.17-90.22
	value<32> p_alu__b;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:77.16-77.25
	value<1> p_is__ebreak;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:76.16-76.23
	value<1> p_is__jalr;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:75.16-75.23
	value<1> p_is__jump;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:74.16-74.28
	value<1> p_branch__taken;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:73.16-73.23
	value<1> p_dmem__we;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:72.16-72.22
	value<1> p_reg__we;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:71.16-71.23
	value<32> p_wb__data;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:70.16-70.23
	value<32> p_alu__res;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:66.17-66.24
	value<32> p_rs2__val;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:65.17-65.24
	value<32> p_rs1__val;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:62.17-62.22
	value<32> p_imm__j;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:61.17-61.22
	value<32> p_imm__u;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:60.17-60.22
	value<32> p_imm__b;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:59.17-59.22
	value<32> p_imm__s;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:58.17-58.22
	value<32> p_imm__i;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:55.16-55.22
	value<7> p_funct7;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:54.16-54.19
	value<5> p_rs2;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:53.16-53.19
	value<5> p_rs1;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:52.16-52.22
	value<3> p_funct3;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:51.16-51.18
	value<5> p_rd;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:50.16-50.22
	value<7> p_opcode;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:46.16-46.23
	value<8> p_pc__word;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:28.13-28.16
	value<32> p_idx;
	// \init: 0
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:26.16-26.22
	wire<1> p_halted;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:20.24-20.29
	/*output*/ value<1> p_ld4__b;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:19.24-19.29
	/*output*/ value<1> p_ld4__g;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:18.24-18.29
	/*output*/ value<1> p_ld4__r;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:17.24-17.31
	/*output*/ value<32> p_alu__out;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:16.24-16.33
	/*output*/ value<32> p_instr__out;
	// \init: 0
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:15.24-15.30
	/*output*/ wire<32> p_pc__out;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:14.24-14.31
	/*output*/ value<32> p_reg__out;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:13.24-13.31
	/*input*/ value<5> p_reg__sel;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:12.24-12.34
	/*input*/ value<32> p_imem__wdata;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:11.24-11.34
	/*input*/ value<8> p_imem__waddr;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:10.24-10.31
	/*input*/ value<1> p_imem__we;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:9.24-9.30
	/*input*/ value<1> p_run__en;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:8.24-8.29
	/*input*/ value<1> p_rst__n;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:7.24-7.30
	/*input*/ value<1> p_sysclk;
	value<1> prev_p_sysclk;
	bool posedge_p_sysclk() const {
		return !prev_p_sysclk.slice<0>().val() && p_sysclk.slice<0>().val();
	}
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:25.16-25.20
	memory<32> memory_p_regs { 32u };
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:24.16-24.20
	memory<32> memory_p_dmem { 256u };
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:23.16-23.20
	memory<32> memory_p_imem { 256u };

	p_rv32__top(interior) {}
	p_rv32__top() {
		reset();
	};

	void reset() override;

	bool eval(performer *performer = nullptr) override;

	template<class ObserverT>
	bool commit(ObserverT &observer) {
		bool changed = false;
		if (i_0_24_memwr_24__5c_imem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_216_24_551__EN_5b_31_3a_0_5d__24_624.commit(observer)) changed = true;
		if (i_4_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_656.commit(observer)) changed = true;
		if (i_3_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_653.commit(observer)) changed = true;
		if (i_3_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_650.commit(observer)) changed = true;
		if (i_5_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_667.commit(observer)) changed = true;
		if (i_2_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_645.commit(observer)) changed = true;
		if (i_2_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_642.commit(observer)) changed = true;
		if (i_5_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_664.commit(observer)) changed = true;
		if (i_4_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_659.commit(observer)) changed = true;
		if (i_0_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_630.commit(observer)) changed = true;
		if (i_0_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_627.commit(observer)) changed = true;
		if (p_halted.commit(observer)) changed = true;
		if (p_pc__out.commit(observer)) changed = true;
		prev_p_sysclk = p_sysclk;
		if (memory_p_regs.commit(observer)) changed = true;
		if (memory_p_dmem.commit(observer)) changed = true;
		if (memory_p_imem.commit(observer)) changed = true;
		return changed;
	}

	bool commit() override {
		observer observer;
		return commit<>(observer);
	}

	void debug_eval();

	void debug_info(debug_items *items, debug_scopes *scopes, std::string path, metadata_map &&cell_attrs = {}) override;
}; // struct p_rv32__top

void p_rv32__top::reset() {
	p_halted = wire<1>{0u};
	p_pc__out = wire<32>{0u};
	static const value<32> mem_init_1[32] {
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
	};
	std::copy(std::begin(mem_init_1), std::end(mem_init_1), &memory_p_regs.data[0]);
	static const value<32> mem_init_2[256] {
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
		value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u}, value<32>{0x00000000u},
	};
	std::copy(std::begin(mem_init_2), std::end(mem_init_2), &memory_p_dmem.data[0]);
	static const value<32> mem_init_3[256] {
		value<32>{0x00500093u}, value<32>{0x00a00113u}, value<32>{0x002081b3u}, value<32>{0xff5ff06fu},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
		value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u}, value<32>{0x00000013u},
	};
	std::copy(std::begin(mem_init_3), std::end(mem_init_3), &memory_p_imem.data[0]);
}

bool p_rv32__top::eval(performer *performer) {
	bool converged = false;
	bool posedge_p_sysclk = this->posedge_p_sysclk();
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:67.55-67.59
	value<32> i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_67_24_memrd_24_562_24__5c_regs__DATA;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:66.51-66.55
	value<32> i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_66_24_memrd_24_559_24__5c_regs__DATA;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:65.51-65.55
	value<32> i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_65_24_memrd_24_556_24__5c_regs__DATA;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:190.27-190.41
	value<32> i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_190_24_add_24_612__Y;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:171.27-171.41
	value<32> i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_171_24_add_24_608__Y;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:170.27-170.41
	value<32> i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_170_24_add_24_607__Y;
	value<1> i_procmux_24_2085__CMP;
	value<1> i_procmux_24_2086__CMP;
	value<1> i_procmux_24_2087__CMP;
	value<1> i_procmux_24_2088__CMP;
	value<1> i_procmux_24_2089__CMP;
	value<1> i_procmux_24_2090__CMP;
	value<1> i_procmux_24_2108__CMP;
	value<1> i_procmux_24_2124__CMP;
	value<1> i_procmux_24_2125__CMP;
	value<1> i_procmux_24_2128__CMP;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:125.39-125.54
	value<32> i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_125_24_add_24_586__Y;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:95.5-205.8
	value<32> i_3_5c_alu__res_5b_31_3a_0_5d_;
	value<1> i_procmux_24_2153__CMP;
	value<1> i_procmux_24_2154__CMP;
	value<1> i_procmux_24_2155__CMP;
	value<1> i_procmux_24_2156__CMP;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:112.40-112.57
	value<1> i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_112_24_lt_24_578__Y;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:111.40-111.75
	value<1> i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_111_24_lt_24_576__Y;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:109.54-109.71
	value<32> i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_109_24_sub_24_572__Y;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:95.5-205.8
	value<32> i_2_5c_alu__res_5b_31_3a_0_5d_;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:226.21-226.41
	value<1> i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_226_24_logic__and_24_661__Y;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:91.26-91.44
	value<1> i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_91_24_eq_24_567__Y;
	value<1> i_auto_24_simple_2e_cc_3a_213_3a_make__patterns__logic_24_2234;
	value<1> i_auto_24_rtlil_2e_cc_3a_3197_3a_Not_24_2239;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:90.26-90.40
	value<1> i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_90_24_eq_24_564__Y;
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:90.44-90.63
	value<1> i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_90_24_eq_24_565__Y;
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:215.13-215.20|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:215.9-231.12
	// cell $procmux$2021
	i_0_24_memwr_24__5c_imem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_216_24_551__EN_5b_31_3a_0_5d__24_624.next.slice<0>() = (p_imem__we ? value<1>{0x1u} : value<1>{0u});
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:47.24-47.28
	// memory \imem read port 0
	auto tmp_0 = memory_index(p_pc__out.curr.slice<9,2>().val(), 0, 256);
	CXXRTL_ASSERT(tmp_0.valid && "out of bounds read");
	if(tmp_0.valid) {
		value<32> tmp_1 = memory_p_imem[tmp_0.index];
		p_instr__out = tmp_1;
	} else {
		p_instr__out = value<32> {};
	}
	// cells $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:236$logic_and$669 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:236$logic_not$668
	p_ld4__g = logic_and<1>(p_run__en, logic_not<1>(p_halted.curr));
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:105.22-105.22|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:105.9-204.16
	// cell $procmux$2181_CMP0
	i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_90_24_eq_24_564__Y = eq_uu<1>(p_instr__out.slice<6,0>().val(), value<7>{0x33u});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:167.16-167.16|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:105.9-204.16
	// cell $procmux$2197_CMP0
	i_procmux_24_2156__CMP = eq_uu<1>(p_instr__out.slice<6,0>().val(), value<7>{0x6fu});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:174.16-174.16|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:105.9-204.16
	// cell $procmux$2190_CMP0
	i_procmux_24_2155__CMP = eq_uu<1>(p_instr__out.slice<6,0>().val(), value<7>{0x67u});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:149.16-149.16|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:105.9-204.16
	// cell $procmux$2214_CMP0
	i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_91_24_eq_24_567__Y = eq_uu<1>(p_instr__out.slice<6,0>().val(), value<7>{0x23u});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:136.16-136.16|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:105.9-204.16
	// cell $procmux$2179_CMP0
	i_procmux_24_2108__CMP = eq_uu<1>(p_instr__out.slice<6,0>().val(), value<7>{0x3u});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:187.16-187.16|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:105.9-204.16
	// cell $procmux$2175_CMP0
	i_procmux_24_2153__CMP = eq_uu<1>(p_instr__out.slice<6,0>().val(), value<7>{0x17u});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:181.16-181.16|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:105.9-204.16
	// cell $procmux$2176_CMP0
	i_procmux_24_2154__CMP = eq_uu<1>(p_instr__out.slice<6,0>().val(), value<7>{0x37u});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:120.16-120.16|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:105.9-204.16
	// cell $procmux$2180_CMP0
	i_procmux_24_2128__CMP = eq_uu<1>(p_instr__out.slice<6,0>().val(), value<7>{0x13u});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:149.16-149.16|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:105.9-204.16
	// cell $procmux$2213
	p_dmem__we = (i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_91_24_eq_24_567__Y ? value<1>{0x1u} : value<1>{0u});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:228.21-228.28|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:228.17-229.51
	// cell $procmux$1770
	i_5_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_667.next.slice<0>() = (p_dmem__we ? value<1>{0x1u} : value<1>{0u});
	// cells $procmux$2183 $procmux$2184_CMP0 $procmux$2073 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:197$eq$614
	p_is__ebreak = (eq_uu<1>(p_instr__out.slice<6,0>().val(), value<7>{0x73u}) ? (eq_uu<1>(p_instr__out, value<32>{0x100073u}) ? value<1>{0x1u} : value<1>{0u}) : value<1>{0u});
	// cells $procmux$2174 $auto$opt_reduce.cc:131:opt_pmux$2229
	p_reg__we = (reduce_or<1>(i_procmux_24_2156__CMP.concat(i_procmux_24_2155__CMP).concat(i_procmux_24_2154__CMP).concat(i_procmux_24_2153__CMP).concat(i_procmux_24_2128__CMP).concat(i_procmux_24_2108__CMP).concat(i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_90_24_eq_24_564__Y).val()) ? value<1>{0x1u} : value<1>{0u});
	// cells $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:226$logic_and$661 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:226$ne$660
	i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_226_24_logic__and_24_661__Y = logic_and<1>(p_reg__we, reduce_bool<1>(p_instr__out.slice<11,7>().val()));
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:226.21-226.41|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:226.17-227.41
	// cell $procmux$1815
	i_5_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_664.next.slice<0>() = (i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_226_24_logic__and_24_661__Y ? value<1>{0x1u} : value<1>{0u});
	// connection
	i_5_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_667.next.slice<31,1>() = i_5_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_667.curr.slice<0>().val().repeat<31>().val();
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:222.17-222.26|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:222.13-230.16
	// cell $procmux$1860
	i_4_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_659.next.slice<0>() = (p_is__ebreak ? value<1>{0u} : i_5_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_667.curr.slice<0>().val());
	// connection
	i_5_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_664.next.slice<31,1>() = i_5_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_664.curr.slice<0>().val().repeat<31>().val();
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:222.17-222.26|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:222.13-230.16
	// cell $procmux$1896
	i_4_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_656.next.slice<0>() = (p_is__ebreak ? value<1>{0u} : i_5_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_664.curr.slice<0>().val());
	// connection
	i_4_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_659.next.slice<31,1>() = i_4_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_659.curr.slice<0>().val().repeat<31>().val();
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:221.22-221.39|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:221.18-231.12
	// cell $procmux$1931
	i_3_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_653.next.slice<0>() = (p_ld4__g ? i_4_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_659.curr.slice<0>().val() : value<1>{0u});
	// connection
	i_4_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_656.next.slice<31,1>() = i_4_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_656.curr.slice<0>().val().repeat<31>().val();
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:221.22-221.39|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:221.18-231.12
	// cell $procmux$1958
	i_3_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_650.next.slice<0>() = (p_ld4__g ? i_4_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_656.curr.slice<0>().val() : value<1>{0u});
	// connection
	i_3_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_653.next.slice<31,1>() = i_3_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_653.curr.slice<0>().val().repeat<31>().val();
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:217.22-217.27|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:217.18-231.12
	// cell $procmux$1985
	i_2_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_645.next.slice<0>() = (p_rst__n ? value<1>{0u} : i_3_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_653.curr.slice<0>().val());
	// connection
	i_3_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_650.next.slice<31,1>() = i_3_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_650.curr.slice<0>().val().repeat<31>().val();
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:217.22-217.27|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:217.18-231.12
	// cell $procmux$2003
	i_2_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_642.next.slice<0>() = (p_rst__n ? value<1>{0u} : i_3_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_650.curr.slice<0>().val());
	// connection
	i_2_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_645.next.slice<31,1>() = i_2_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_645.curr.slice<0>().val().repeat<31>().val();
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:215.13-215.20|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:215.9-231.12
	// cell $procmux$2030
	i_0_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_630.next.slice<0>() = (p_imem__we ? value<1>{0u} : i_2_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_645.curr.slice<0>().val());
	// connection
	i_2_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_642.next.slice<31,1>() = i_2_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_642.curr.slice<0>().val().repeat<31>().val();
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:215.13-215.20|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:215.9-231.12
	// cell $procmux$2039
	i_0_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_627.next.slice<0>() = (p_imem__we ? value<1>{0u} : i_2_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_642.curr.slice<0>().val());
	// connection
	i_0_24_memwr_24__5c_imem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_216_24_551__EN_5b_31_3a_0_5d__24_624.next.slice<31,1>() = i_0_24_memwr_24__5c_imem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_216_24_551__EN_5b_31_3a_0_5d__24_624.curr.slice<0>().val().repeat<31>().val();
	// connection
	i_0_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_630.next.slice<31,1>() = i_0_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_630.curr.slice<0>().val().repeat<31>().val();
	// connection
	i_0_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_627.next.slice<31,1>() = i_0_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_627.curr.slice<0>().val().repeat<31>().val();
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:66.51-66.55
	// memory \regs read port 1
	auto tmp_2 = memory_index(p_instr__out.slice<24,20>().val(), 0, 32);
	CXXRTL_ASSERT(tmp_2.valid && "out of bounds read");
	if(tmp_2.valid) {
		value<32> tmp_3 = memory_p_regs[tmp_2.index];
		i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_66_24_memrd_24_559_24__5c_regs__DATA = tmp_3;
	} else {
		i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_66_24_memrd_24_559_24__5c_regs__DATA = value<32> {};
	}
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:154.16-154.16|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:105.9-204.16
	// cell $procmux$2205_CMP0
	i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_90_24_eq_24_565__Y = eq_uu<1>(p_instr__out.slice<6,0>().val(), value<7>{0x63u});
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:65.51-65.55
	// memory \regs read port 0
	auto tmp_4 = memory_index(p_instr__out.slice<19,15>().val(), 0, 32);
	CXXRTL_ASSERT(tmp_4.valid && "out of bounds read");
	if(tmp_4.valid) {
		value<32> tmp_5 = memory_p_regs[tmp_4.index];
		i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_65_24_memrd_24_556_24__5c_regs__DATA = tmp_5;
	} else {
		i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_65_24_memrd_24_556_24__5c_regs__DATA = value<32> {};
	}
	// cells $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:66$ternary$560 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:66$eq$558
	p_rs2__val = (logic_not<1>(p_instr__out.slice<24,20>().val()) ? value<32>{0u} : i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_66_24_memrd_24_559_24__5c_regs__DATA);
	// cells $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:65$ternary$557 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:65$eq$555
	p_rs1__val = (logic_not<1>(p_instr__out.slice<19,15>().val()) ? value<32>{0u} : i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_65_24_memrd_24_556_24__5c_regs__DATA);
	// cells $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:90$ternary$569 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:90$logic_or$566 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:91$ternary$568
	p_alu__b = (logic_or<1>(i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_90_24_eq_24_564__Y, i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_90_24_eq_24_565__Y) ? p_rs2__val : (i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_91_24_eq_24_567__Y ? p_instr__out.slice<31>().val().repeat<20>().concat(p_instr__out.slice<31,25>()).concat(p_instr__out.slice<11,7>()).val() : p_instr__out.slice<31>().val().repeat<20>().concat(p_instr__out.slice<31,20>()).val()));
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:157.27-157.44
	// cell $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:157$sub$600
	i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_109_24_sub_24_572__Y = sub_uu<32>(p_rs1__val, p_rs2__val);
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:161.45-161.80
	// cell $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:161$lt$603
	i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_111_24_lt_24_576__Y = lt_ss<1>(p_rs1__val, p_rs2__val);
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:163.45-163.62
	// cell $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:163$lt$605
	i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_112_24_lt_24_578__Y = lt_uu<1>(p_rs1__val, p_rs2__val);
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:110.63-110.63|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:108.17-118.24
	// cell $procmux$2145_CMP0
	i_procmux_24_2125__CMP = eq_uu<1>(p_instr__out.slice<14,12>().val(), value<3>{0x2u});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:109.95-109.95|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:108.17-118.24
	// cell $procmux$2146_CMP0
	i_procmux_24_2089__CMP = eq_uu<1>(p_instr__out.slice<14,12>().val(), value<3>{0x1u});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:108.30-108.30|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:108.17-118.24
	// cell $procmux$2147_CMP0
	i_procmux_24_2090__CMP = logic_not<1>(p_instr__out.slice<14,12>().val());
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:111.93-111.93|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:108.17-118.24
	// cell $procmux$2144_CMP0
	i_procmux_24_2124__CMP = eq_uu<1>(p_instr__out.slice<14,12>().val(), value<3>{0x3u});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:112.75-112.75|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:108.17-118.24
	// cell $procmux$2143_CMP0
	i_procmux_24_2088__CMP = eq_uu<1>(p_instr__out.slice<14,12>().val(), value<3>{0x4u});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:115.57-115.57|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:108.17-118.24
	// cell $procmux$2140_CMP0
	i_procmux_24_2085__CMP = eq_uu<1>(p_instr__out.slice<14,12>().val(), value<3>{0x7u});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:114.117-114.117|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:108.17-118.24
	// cell $procmux$2141_CMP0
	i_procmux_24_2086__CMP = eq_uu<1>(p_instr__out.slice<14,12>().val(), value<3>{0x6u});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:113.57-113.57|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:108.17-118.24
	// cell $procmux$2142_CMP0
	i_procmux_24_2087__CMP = eq_uu<1>(p_instr__out.slice<14,12>().val(), value<3>{0x5u});
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:177.28-177.43
	// cell $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:177$add$609
	i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_125_24_add_24_586__Y = add_uu<32>(p_rs1__val, p_instr__out.slice<31>().val().repeat<20>().concat(p_instr__out.slice<31,20>()).val());
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:191.27-191.41
	// cell $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:191$add$613
	i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_190_24_add_24_612__Y = add_uu<32>(p_pc__out.curr, p_instr__out.slice<31,12>().concat(value<12>{0u}).val());
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:210.43-210.57
	// cell $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:210$add$615
	i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_170_24_add_24_607__Y = add_uu<32>(p_pc__out.curr, p_instr__out.slice<31>().val().repeat<12>().concat(p_instr__out.slice<19,12>()).concat(p_instr__out.slice<20>()).concat(p_instr__out.slice<30,21>()).concat(value<1>{0u}).val());
	// cells $procmux$2139 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:116$and$585 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:115$or$584 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:114$ternary$583 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:114$sshr$581 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:114$shr$582 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:113$xor$580 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:112$ternary$579 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:111$ternary$577 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:110$shl$575 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:109$ternary$574 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:109$add$573
	i_2_5c_alu__res_5b_31_3a_0_5d_ = (i_procmux_24_2085__CMP ? and_uu<32>(p_rs1__val, p_rs2__val) : (i_procmux_24_2086__CMP ? or_uu<32>(p_rs1__val, p_rs2__val) : (i_procmux_24_2087__CMP ? (p_instr__out.slice<30>().val() ? sshr_uu<32>(p_rs1__val, p_rs2__val.slice<4,0>().val()) : shr_uu<32>(p_rs1__val, p_rs2__val.slice<4,0>().val())) : (i_procmux_24_2088__CMP ? xor_uu<32>(p_rs1__val, p_rs2__val) : (i_procmux_24_2124__CMP ? (i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_112_24_lt_24_578__Y ? value<32>{0x1u} : value<32>{0u}) : (i_procmux_24_2125__CMP ? (i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_111_24_lt_24_576__Y ? value<32>{0x1u} : value<32>{0u}) : (i_procmux_24_2089__CMP ? shl_uu<32>(p_rs1__val, p_rs2__val.slice<4,0>().val()) : (i_procmux_24_2090__CMP ? (p_instr__out.slice<30>().val() ? i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_109_24_sub_24_572__Y : add_uu<32>(p_rs1__val, p_rs2__val)) : value<32>{0u}))))))));
	// cells $procmux$2118 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:132$ternary$597 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:132$sshr$595 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:132$shr$596 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:131$shl$594 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:130$and$593 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:129$or$592 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:128$xor$591 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:127$ternary$590 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:127$lt$589 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:126$ternary$588 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:126$lt$587
	i_3_5c_alu__res_5b_31_3a_0_5d_ = (i_procmux_24_2087__CMP ? (p_instr__out.slice<30>().val() ? sshr_uu<32>(p_rs1__val, p_alu__b.slice<4,0>().val()) : shr_uu<32>(p_rs1__val, p_alu__b.slice<4,0>().val())) : (i_procmux_24_2089__CMP ? shl_uu<32>(p_rs1__val, p_alu__b.slice<4,0>().val()) : (i_procmux_24_2085__CMP ? and_uu<32>(p_rs1__val, p_instr__out.slice<31>().val().repeat<20>().concat(p_instr__out.slice<31,20>()).val()) : (i_procmux_24_2086__CMP ? or_uu<32>(p_rs1__val, p_instr__out.slice<31>().val().repeat<20>().concat(p_instr__out.slice<31,20>()).val()) : (i_procmux_24_2088__CMP ? xor_uu<32>(p_rs1__val, p_instr__out.slice<31>().val().repeat<20>().concat(p_instr__out.slice<31,20>()).val()) : (i_procmux_24_2124__CMP ? (lt_uu<1>(p_rs1__val, p_instr__out.slice<31>().val().repeat<20>().concat(p_instr__out.slice<31,20>()).val()) ? value<32>{0x1u} : value<32>{0u}) : (i_procmux_24_2125__CMP ? (lt_ss<1>(p_rs1__val, p_instr__out.slice<31>().val().repeat<20>().concat(p_instr__out.slice<31,20>()).val()) ? value<32>{0x1u} : value<32>{0u}) : (i_procmux_24_2090__CMP ? i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_125_24_add_24_586__Y : value<32>{0u}))))))));
	// cells $procmux$2162 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:152$add$599
	p_alu__res = (i_procmux_24_2153__CMP ? i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_190_24_add_24_612__Y : (i_procmux_24_2154__CMP ? p_instr__out.slice<31,12>().concat(value<12>{0u}).val() : (i_procmux_24_2155__CMP ? i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_125_24_add_24_586__Y.slice<31,1>().concat(value<1>{0u}).val() : (i_procmux_24_2156__CMP ? i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_170_24_add_24_607__Y : (i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_90_24_eq_24_565__Y ? i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_109_24_sub_24_572__Y : (i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_91_24_eq_24_567__Y ? add_uu<32>(p_rs1__val, p_instr__out.slice<31>().val().repeat<20>().concat(p_instr__out.slice<31,25>()).concat(p_instr__out.slice<11,7>()).val()) : (i_procmux_24_2108__CMP ? i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_125_24_add_24_586__Y : (i_procmux_24_2128__CMP ? i_3_5c_alu__res_5b_31_3a_0_5d_ : (i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_90_24_eq_24_564__Y ? i_2_5c_alu__res_5b_31_3a_0_5d_ : value<32>{0u})))))))));
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:93.30-93.34
	// memory \dmem read port 0
	auto tmp_6 = memory_index(p_alu__res.slice<9,2>().val(), 0, 256);
	CXXRTL_ASSERT(tmp_6.valid && "out of bounds read");
	if(tmp_6.valid) {
		value<32> tmp_7 = memory_p_dmem[tmp_6.index];
		p_dmem__rdata = tmp_7;
	} else {
		p_dmem__rdata = value<32> {};
	}
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:212.43-212.57
	// cell $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:212$add$617
	i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_171_24_add_24_608__Y = add_uu<32>(p_pc__out.curr, value<32>{0x4u});
	// cells $procmux$2152 $auto$opt_reduce.cc:131:opt_pmux$2231 $procmux$2102
	p_wb__data = (i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_90_24_eq_24_564__Y ? i_2_5c_alu__res_5b_31_3a_0_5d_ : (i_procmux_24_2128__CMP ? i_3_5c_alu__res_5b_31_3a_0_5d_ : (i_procmux_24_2108__CMP ? (i_procmux_24_2087__CMP ? value<16>{0u}.concat(p_dmem__rdata.slice<15,0>()).val() : (i_procmux_24_2088__CMP ? value<24>{0u}.concat(p_dmem__rdata.slice<7,0>()).val() : (i_procmux_24_2089__CMP ? p_dmem__rdata.slice<15>().val().repeat<16>().concat(p_dmem__rdata.slice<15,0>()).val() : (i_procmux_24_2090__CMP ? p_dmem__rdata.slice<7>().val().repeat<24>().concat(p_dmem__rdata.slice<7,0>()).val() : p_dmem__rdata)))) : (reduce_or<1>(i_procmux_24_2156__CMP.concat(i_procmux_24_2155__CMP).val()) ? i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_171_24_add_24_608__Y : (i_procmux_24_2154__CMP ? p_instr__out.slice<31,12>().concat(value<12>{0u}).val() : (i_procmux_24_2153__CMP ? i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_190_24_add_24_612__Y : value<32>{0u}))))));
	// cells $procmux$2204 $procmux$2084 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:164$ge$606 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:162$ge$604 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:160$ne$602 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:159$eq$601
	p_branch__taken = (i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_90_24_eq_24_565__Y ? (i_procmux_24_2085__CMP ? ge_uu<1>(p_rs1__val, p_rs2__val) : (i_procmux_24_2086__CMP ? i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_112_24_lt_24_578__Y : (i_procmux_24_2087__CMP ? ge_ss<1>(p_rs1__val, p_rs2__val) : (i_procmux_24_2088__CMP ? i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_111_24_lt_24_576__Y : (i_procmux_24_2089__CMP ? ne_uu<1>(p_rs1__val, p_rs2__val) : (i_procmux_24_2090__CMP ? eq_uu<1>(p_rs1__val, p_rs2__val) : value<1>{0u})))))) : value<1>{0u});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:167.16-167.16|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:105.9-204.16
	// cell $procmux$2196
	p_is__jump = (i_procmux_24_2156__CMP ? value<1>{0x1u} : value<1>{0u});
	// \full_case: 1
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:174.16-174.16|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:105.9-204.16
	// cell $procmux$2189
	p_is__jalr = (i_procmux_24_2155__CMP ? value<1>{0x1u} : value<1>{0u});
	// cells $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:209$ternary$620 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:210$ternary$619 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:211$ternary$618 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:211$add$616
	p_next__pc = (p_is__jalr ? p_alu__res : (p_is__jump ? i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_170_24_add_24_607__Y : (p_branch__taken ? add_uu<32>(p_pc__out.curr, p_instr__out.slice<31>().val().repeat<20>().concat(p_instr__out.slice<7>()).concat(p_instr__out.slice<30,25>()).concat(p_instr__out.slice<11,8>()).concat(value<1>{0u}).val()) : i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_171_24_add_24_608__Y)));
	// cell $auto$simple.cc:95:create_not$2238
	i_auto_24_rtlil_2e_cc_3a_3197_3a_Not_24_2239 = not_u<1>(p_imem__we);
	// cell $auto$simple.cc:214:make_patterns_logic$2235
	i_auto_24_simple_2e_cc_3a_213_3a_make__patterns__logic_24_2234 = reduce_bool<1>(p_ld4__g.concat(p_rst__n).val());
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:67.55-67.59
	// memory \regs read port 2
	auto tmp_8 = memory_index(p_reg__sel, 0, 32);
	CXXRTL_ASSERT(tmp_8.valid && "out of bounds read");
	if(tmp_8.valid) {
		value<32> tmp_9 = memory_p_regs[tmp_8.index];
		i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_67_24_memrd_24_562_24__5c_regs__DATA = tmp_9;
	} else {
		i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_67_24_memrd_24_562_24__5c_regs__DATA = value<32> {};
	}
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:216.13-216.43
	// memory \imem write port 0
	if (posedge_p_sysclk) {
		// \full_case: 1
		// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:215.13-215.20|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:215.9-231.12
		// cell $procmux$2027
		auto tmp_10 = memory_index((p_imem__we ? p_imem__waddr : value<8>{0u}), 0, 256);
		CXXRTL_ASSERT(tmp_10.valid && "out of bounds write");
		if (tmp_10.valid) {
			// \full_case: 1
			// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:215.13-215.20|D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:215.9-231.12
			// cell $procmux$2024
			memory_p_imem.update(tmp_10.index, (p_imem__we ? p_imem__wdata : value<32>{0u}), i_0_24_memwr_24__5c_imem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_216_24_551__EN_5b_31_3a_0_5d__24_624.curr.slice<0>().val().repeat<32>().val(), 0);
		}
	}
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:229.21-229.50
	// memory \dmem write port 0
	if (posedge_p_sysclk) {
		// cells $procmux$2036 $procmux$1997 $procmux$1949 $procmux$1884 $procmux$1800
		auto tmp_11 = memory_index((p_imem__we ? value<8>{0u} : (p_rst__n ? value<8>{0u} : (p_ld4__g ? (p_is__ebreak ? value<8>{0u} : (p_dmem__we ? p_alu__res.slice<9,2>().val() : value<8>{0u})) : value<8>{0u}))), 0, 256);
		CXXRTL_ASSERT(tmp_11.valid && "out of bounds write");
		if (tmp_11.valid) {
			// cells $procmux$2033 $procmux$1991 $procmux$1940 $procmux$1872 $procmux$1785
			memory_p_dmem.update(tmp_11.index, (p_imem__we ? value<32>{0u} : (p_rst__n ? value<32>{0u} : (p_ld4__g ? (p_is__ebreak ? value<32>{0u} : (p_dmem__we ? p_rs2__val : value<32>{0u})) : value<32>{0u}))), i_0_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_630.curr.slice<0>().val().repeat<32>().val(), 0);
		}
	}
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:227.21-227.40
	// memory \regs write port 0
	if (posedge_p_sysclk) {
		// cells $procmux$2045 $procmux$2015 $procmux$1976 $procmux$1920 $procmux$1845
		auto tmp_12 = memory_index((p_imem__we ? value<5>{0u} : (p_rst__n ? value<5>{0u} : (p_ld4__g ? (p_is__ebreak ? value<5>{0u} : (i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_226_24_logic__and_24_661__Y ? p_instr__out.slice<11,7>().val() : value<5>{0u})) : value<5>{0u}))), 0, 32);
		CXXRTL_ASSERT(tmp_12.valid && "out of bounds write");
		if (tmp_12.valid) {
			// cells $procmux$2042 $procmux$2009 $procmux$1967 $procmux$1908 $procmux$1830
			memory_p_regs.update(tmp_12.index, (p_imem__we ? value<32>{0u} : (p_rst__n ? value<32>{0u} : (p_ld4__g ? (p_is__ebreak ? value<32>{0u} : (i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_226_24_logic__and_24_661__Y ? p_wb__data : value<32>{0u})) : value<32>{0u}))), i_0_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_627.curr.slice<0>().val().repeat<32>().val(), 0);
		}
	}
	// cells $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:67$ternary$563 $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:67$eq$561
	p_reg__out = (logic_not<1>(p_reg__sel) ? value<32>{0u} : i_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_67_24_memrd_24_562_24__5c_regs__DATA);
	// cells $auto$ff.cc:337:slice$2242 $procmux$2063 $procmux$2061 $auto$simple.cc:231:make_patterns_logic$2241 $auto$simple.cc:214:make_patterns_logic$2237
	if (posedge_p_sysclk) {
		if (reduce_and<1>(i_auto_24_rtlil_2e_cc_3a_3197_3a_Not_24_2239.concat(ne_uu<1>(p_is__ebreak.concat(p_rst__n).val(), value<2>{0x2u})).concat(i_auto_24_simple_2e_cc_3a_213_3a_make__patterns__logic_24_2234).val()) == value<1> {1u}) {
			p_pc__out.next = (p_ld4__g ? (p_is__ebreak ? value<32>{0u} : p_next__pc) : value<32>{0u});
			if (p_rst__n == value<1> {1u}) {
				p_pc__out.next = value<32>{0u};
			}
		}
	}
	// cells $auto$ff.cc:337:slice$2252 $procmux$2051 $procmux$2049 $auto$simple.cc:231:make_patterns_logic$2251 $auto$simple.cc:214:make_patterns_logic$2247
	if (posedge_p_sysclk) {
		if (reduce_and<1>(reduce_bool<1>(p_is__ebreak.concat(p_rst__n).val()).concat(i_auto_24_rtlil_2e_cc_3a_3197_3a_Not_24_2239).concat(i_auto_24_simple_2e_cc_3a_213_3a_make__patterns__logic_24_2234).val()) == value<1> {1u}) {
			p_halted.next = (p_ld4__g ? (p_is__ebreak ? value<1>{0x1u} : value<1>{0u}) : value<1>{0u});
			if (p_rst__n == value<1> {1u}) {
				p_halted.next = value<1>{0u};
			}
		}
	}
	// \src: D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:237.20-237.41
	// cell $D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:237$logic_or$670
	p_ld4__b = logic_or<1>(p_imem__we, p_alu__res.slice<0>().val());
	// connection
	p_alu__out = p_alu__res;
	// connection
	p_ld4__r = p_halted.curr;
	// connection
	p_idx = value<32>{0x100u};
	// connection
	p_pc__word = p_pc__out.curr.slice<9,2>().val();
	// connection
	p_opcode = p_instr__out.slice<6,0>().val();
	// connection
	p_rd = p_instr__out.slice<11,7>().val();
	// connection
	p_funct3 = p_instr__out.slice<14,12>().val();
	// connection
	p_rs1 = p_instr__out.slice<19,15>().val();
	// connection
	p_rs2 = p_instr__out.slice<24,20>().val();
	// connection
	p_funct7 = p_instr__out.slice<31,25>().val();
	// connection
	p_imm__i = p_instr__out.slice<31>().val().repeat<20>().concat(p_instr__out.slice<31,20>()).val();
	// connection
	p_imm__s = p_instr__out.slice<31>().val().repeat<20>().concat(p_instr__out.slice<31,25>()).concat(p_instr__out.slice<11,7>()).val();
	// connection
	p_imm__b = p_instr__out.slice<31>().val().repeat<20>().concat(p_instr__out.slice<7>()).concat(p_instr__out.slice<30,25>()).concat(p_instr__out.slice<11,8>()).concat(value<1>{0u}).val();
	// connection
	p_imm__u = p_instr__out.slice<31,12>().concat(value<12>{0u}).val();
	// connection
	p_imm__j = p_instr__out.slice<31>().val().repeat<12>().concat(p_instr__out.slice<19,12>()).concat(p_instr__out.slice<20>()).concat(p_instr__out.slice<30,21>()).concat(value<1>{0u}).val();
	// connection
	p_shamt = p_alu__b.slice<4,0>().val();
	return converged;
}

void p_rv32__top::debug_eval() {
}

CXXRTL_EXTREMELY_COLD
void p_rv32__top::debug_info(debug_items *items, debug_scopes *scopes, std::string path, metadata_map &&cell_attrs) {
	assert(path.empty() || path[path.size() - 1] == ' ');
	if (scopes) {
		scopes->add(path.empty() ? path : path.substr(0, path.size() - 1), "rv32_top", metadata_map({
			{ "top", UINT64_C(1) },
			{ "src", "D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:6.1-239.10" },
		}), std::move(cell_attrs));
	}
	if (items) {
		items->add(path, "0$memwr$\\imem$D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:216$551_EN[31:0]$624", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8\000", i_0_24_memwr_24__5c_imem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_216_24_551__EN_5b_31_3a_0_5d__24_624, 0, debug_item::GENERATED|debug_item::DRIVEN_COMB);
		items->add(path, "4$memwr$\\regs$D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:227$552_EN[31:0]$656", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8\000", i_4_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_656, 0, debug_item::GENERATED|debug_item::DRIVEN_COMB);
		items->add(path, "3$memwr$\\dmem$D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:229$553_EN[31:0]$653", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8\000", i_3_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_653, 0, debug_item::GENERATED|debug_item::DRIVEN_COMB);
		items->add(path, "3$memwr$\\regs$D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:227$552_EN[31:0]$650", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8\000", i_3_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_650, 0, debug_item::GENERATED|debug_item::DRIVEN_COMB);
		items->add(path, "5$memwr$\\dmem$D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:229$553_EN[31:0]$667", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8\000", i_5_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_667, 0, debug_item::GENERATED|debug_item::DRIVEN_COMB);
		items->add(path, "2$memwr$\\dmem$D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:229$553_EN[31:0]$645", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8\000", i_2_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_645, 0, debug_item::GENERATED|debug_item::DRIVEN_COMB);
		items->add(path, "2$memwr$\\regs$D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:227$552_EN[31:0]$642", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8\000", i_2_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_642, 0, debug_item::GENERATED|debug_item::DRIVEN_COMB);
		items->add(path, "5$memwr$\\regs$D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:227$552_EN[31:0]$664", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8\000", i_5_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_664, 0, debug_item::GENERATED|debug_item::DRIVEN_COMB);
		items->add(path, "4$memwr$\\dmem$D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:229$553_EN[31:0]$659", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8\000", i_4_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_659, 0, debug_item::GENERATED|debug_item::DRIVEN_COMB);
		items->add(path, "0$memwr$\\dmem$D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:229$553_EN[31:0]$630", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8\000", i_0_24_memwr_24__5c_dmem_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_229_24_553__EN_5b_31_3a_0_5d__24_630, 0, debug_item::GENERATED|debug_item::DRIVEN_COMB);
		items->add(path, "0$memwr$\\regs$D:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:227$552_EN[31:0]$627", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:214.5-232.8\000", i_0_24_memwr_24__5c_regs_24_D_3a__2f_OPENFPGA_2d_ESP_2f_examples_2f_rv32i__frdm__mcxa156_2f_build_2f_rv32__top_2e_v_3a_227_24_552__EN_5b_31_3a_0_5d__24_627, 0, debug_item::GENERATED|debug_item::DRIVEN_COMB);
		items->add(path, "next_pc", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:209.17-209.24\000", p_next__pc, 0, debug_item::DRIVEN_COMB);
		items->add(path, "dmem_rdata", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:93.17-93.27\000", p_dmem__rdata, 0, debug_item::DRIVEN_COMB);
		items->add(path, "shamt", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:92.17-92.22\000", p_shamt, 0, debug_item::DRIVEN_COMB);
		items->add(path, "alu_b", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:90.17-90.22\000", p_alu__b, 0, debug_item::DRIVEN_COMB);
		items->add(path, "is_ebreak", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:77.16-77.25\000", p_is__ebreak, 0, debug_item::DRIVEN_COMB);
		items->add(path, "is_jalr", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:76.16-76.23\000", p_is__jalr, 0, debug_item::DRIVEN_COMB);
		items->add(path, "is_jump", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:75.16-75.23\000", p_is__jump, 0, debug_item::DRIVEN_COMB);
		items->add(path, "branch_taken", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:74.16-74.28\000", p_branch__taken, 0, debug_item::DRIVEN_COMB);
		items->add(path, "dmem_we", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:73.16-73.23\000", p_dmem__we, 0, debug_item::DRIVEN_COMB);
		items->add(path, "reg_we", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:72.16-72.22\000", p_reg__we, 0, debug_item::DRIVEN_COMB);
		items->add(path, "wb_data", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:71.16-71.23\000", p_wb__data, 0, debug_item::DRIVEN_COMB);
		items->add(path, "alu_res", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:70.16-70.23\000", p_alu__res, 0, debug_item::DRIVEN_COMB);
		items->add(path, "rs2_val", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:66.17-66.24\000", p_rs2__val, 0, debug_item::DRIVEN_COMB);
		items->add(path, "rs1_val", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:65.17-65.24\000", p_rs1__val, 0, debug_item::DRIVEN_COMB);
		items->add(path, "imm_j", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:62.17-62.22\000", p_imm__j, 0, debug_item::DRIVEN_COMB);
		items->add(path, "imm_u", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:61.17-61.22\000", p_imm__u, 0, debug_item::DRIVEN_COMB);
		items->add(path, "imm_b", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:60.17-60.22\000", p_imm__b, 0, debug_item::DRIVEN_COMB);
		items->add(path, "imm_s", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:59.17-59.22\000", p_imm__s, 0, debug_item::DRIVEN_COMB);
		items->add(path, "imm_i", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:58.17-58.22\000", p_imm__i, 0, debug_item::DRIVEN_COMB);
		items->add(path, "funct7", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:55.16-55.22\000", p_funct7, 0, debug_item::DRIVEN_COMB);
		items->add(path, "rs2", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:54.16-54.19\000", p_rs2, 0, debug_item::DRIVEN_COMB);
		items->add(path, "rs1", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:53.16-53.19\000", p_rs1, 0, debug_item::DRIVEN_COMB);
		items->add(path, "funct3", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:52.16-52.22\000", p_funct3, 0, debug_item::DRIVEN_COMB);
		items->add(path, "rd", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:51.16-51.18\000", p_rd, 0, debug_item::DRIVEN_COMB);
		items->add(path, "opcode", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:50.16-50.22\000", p_opcode, 0, debug_item::DRIVEN_COMB);
		items->add(path, "pc_word", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:46.16-46.23\000", p_pc__word, 0, debug_item::DRIVEN_COMB);
		static const value<32> const_p_idx = value<32>{0x100u};
		items->add(path, "idx", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:28.13-28.16\000", const_p_idx);
		items->add(path, "halted", "init\000u\000\000\000\000\000\000\000\000src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:26.16-26.22\000", p_halted, 0, debug_item::DRIVEN_SYNC);
		items->add(path, "ld4_b", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:20.24-20.29\000", p_ld4__b, 0, debug_item::OUTPUT|debug_item::DRIVEN_COMB);
		items->add(path, "ld4_g", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:19.24-19.29\000", p_ld4__g, 0, debug_item::OUTPUT|debug_item::DRIVEN_COMB);
		items->add(path, "ld4_r", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:18.24-18.29\000", p_ld4__r, 0, debug_item::OUTPUT|debug_item::DRIVEN_COMB);
		items->add(path, "alu_out", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:17.24-17.31\000", p_alu__out, 0, debug_item::OUTPUT|debug_item::DRIVEN_COMB);
		items->add(path, "instr_out", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:16.24-16.33\000", p_instr__out, 0, debug_item::OUTPUT|debug_item::DRIVEN_COMB);
		items->add(path, "pc_out", "init\000u\000\000\000\000\000\000\000\000src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:15.24-15.30\000", p_pc__out, 0, debug_item::OUTPUT|debug_item::DRIVEN_SYNC);
		items->add(path, "reg_out", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:14.24-14.31\000", p_reg__out, 0, debug_item::OUTPUT|debug_item::DRIVEN_COMB);
		items->add(path, "reg_sel", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:13.24-13.31\000", p_reg__sel, 0, debug_item::INPUT|debug_item::UNDRIVEN);
		items->add(path, "imem_wdata", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:12.24-12.34\000", p_imem__wdata, 0, debug_item::INPUT|debug_item::UNDRIVEN);
		items->add(path, "imem_waddr", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:11.24-11.34\000", p_imem__waddr, 0, debug_item::INPUT|debug_item::UNDRIVEN);
		items->add(path, "imem_we", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:10.24-10.31\000", p_imem__we, 0, debug_item::INPUT|debug_item::UNDRIVEN);
		items->add(path, "run_en", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:9.24-9.30\000", p_run__en, 0, debug_item::INPUT|debug_item::UNDRIVEN);
		items->add(path, "rst_n", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:8.24-8.29\000", p_rst__n, 0, debug_item::INPUT|debug_item::UNDRIVEN);
		items->add(path, "sysclk", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:7.24-7.30\000", p_sysclk, 0, debug_item::INPUT|debug_item::UNDRIVEN);
		items->add(path, "regs", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:25.16-25.20\000", memory_p_regs, 0);
		items->add(path, "dmem", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:24.16-24.20\000", memory_p_dmem, 0);
		items->add(path, "imem", "src\000sD:/OPENFPGA-ESP/examples/rv32i_frdm_mcxa156/build/rv32_top.v:23.16-23.20\000", memory_p_imem, 0);
	}
}

} // namespace cxxrtl_design

extern "C"
cxxrtl_toplevel cxxrtl_design_create() {
	return new _cxxrtl_toplevel { std::unique_ptr<cxxrtl_design::p_rv32__top>(new cxxrtl_design::p_rv32__top) };
}
