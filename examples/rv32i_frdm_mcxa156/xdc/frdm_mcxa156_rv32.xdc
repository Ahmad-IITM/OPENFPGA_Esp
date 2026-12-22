# OpenFPGA-ESP Virtual Z7-20 <-> NXP FRDM-MCXA156 (MCXA156VLL)
# Constraints for Single-Cycle RV32I Core (`rv32_top`)

# System Clock (P3_1 software step indicator)
set_property -dict { PACKAGE_PIN H16 IOSTANDARD LVCMOS33 } [get_ports { sysclk }];
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports { sysclk }];

# Push Buttons: SW2 (P1_7 -> rst_n), SW3 (P0_6 / P3_29 -> run_en)
set_property -dict { PACKAGE_PIN D19 IOSTANDARD LVCMOS33 } [get_ports { rst_n }];
set_property -dict { PACKAGE_PIN D20 IOSTANDARD LVCMOS33 } [get_ports { run_en }];

# On-board D12 RGB LED: P3_12 (Red), P3_13 (Green), P3_0 (Blue)
set_property -dict { PACKAGE_PIN N15 IOSTANDARD LVCMOS33 } [get_ports { ld4_r }];
set_property -dict { PACKAGE_PIN G17 IOSTANDARD LVCMOS33 } [get_ports { ld4_g }];
set_property -dict { PACKAGE_PIN L15 IOSTANDARD LVCMOS33 } [get_ports { ld4_b }];
