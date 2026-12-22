// OpenFPGA-ESP Single-Cycle RV32I Core Template (`rv32_top`)
// Target: NXP FRDM-MCXA156 (120 KB ECC SRAM) / Zynq-7020
// Synchronous 256x32 IMEM (1 KB) + 256x32 DMEM (1 KB) + 32x32 RegFile (128 B)
// Zero inferred latches: all combinational blocks assign full defaults.

module rv32_top (
    input  wire        sysclk,
    input  wire        rst_n,       // SW2 (P1_7, active-low reset; normalized or active-low)
    input  wire        run_en,      // SW3 (P0_6 / P3_29)
    input  wire        imem_we,
    input  wire [7:0]  imem_waddr,
    input  wire [31:0] imem_wdata,
    input  wire [4:0]  reg_sel,
    output wire [31:0] reg_out,
    output reg  [31:0] pc_out,
    output wire [31:0] instr_out,
    output wire [31:0] alu_out,
    output wire        ld4_r,       // P3_12 Red: halted / EBREAK
    output wire        ld4_g,       // P3_13 Green: running
    output wire        ld4_b        // P3_0 Blue: IMEM write / ALU LSB activity
);
    // Synchronous memories (256 x 32-bit = 1024 B each)
    reg [31:0] imem [0:255];
    reg [31:0] dmem [0:255];
    reg [31:0] regs [0:31];
    reg        halted;

    integer idx;
    initial begin
        pc_out = 32'h0000_0000;
        halted = 1'b0;
        for (idx = 0; idx < 32; idx = idx + 1)
            regs[idx] = 32'h0000_0000;
        for (idx = 0; idx < 256; idx = idx + 1) begin
            imem[idx] = 32'h0000_0013; // NOP (ADDI x0, x0, 0)
            dmem[idx] = 32'h0000_0000;
        end
        // Default demo program: x1 = 5, x2 = 10, x3 = x1 + x2 (15), loop
        imem[0] = 32'h0050_0093; // addi x1, x0, 5
        imem[1] = 32'h00A0_0113; // addi x2, x0, 10
        imem[2] = 32'h0020_81B3; // add  x3, x1, x2
        imem[3] = 32'hFF5F_F06F; // jal  x0, -12 (loop to 0)
    end

    // Instruction fetch (word-addressed)
    wire [7:0] pc_word = pc_out[9:2];
    assign instr_out = imem[pc_word];

    // Decode fields
    wire [6:0] opcode = instr_out[6:0];
    wire [4:0] rd     = instr_out[11:7];
    wire [2:0] funct3 = instr_out[14:12];
    wire [4:0] rs1    = instr_out[19:15];
    wire [4:0] rs2    = instr_out[24:20];
    wire [6:0] funct7 = instr_out[31:25];

    // Immediates
    wire [31:0] imm_i = {{20{instr_out[31]}}, instr_out[31:20]};
    wire [31:0] imm_s = {{20{instr_out[31]}}, instr_out[31:25], instr_out[11:7]};
    wire [31:0] imm_b = {{19{instr_out[31]}}, instr_out[31], instr_out[7], instr_out[30:25], instr_out[11:8], 1'b0};
    wire [31:0] imm_u = {instr_out[31:12], 12'h000};
    wire [31:0] imm_j = {{11{instr_out[31]}}, instr_out[31], instr_out[19:12], instr_out[20], instr_out[30:21], 1'b0};

    // Register file reads (x0 hardwired to 0)
    wire [31:0] rs1_val = (rs1 == 5'd0) ? 32'h0 : regs[rs1];
    wire [31:0] rs2_val = (rs2 == 5'd0) ? 32'h0 : regs[rs2];
    assign reg_out      = (reg_sel == 5'd0) ? 32'h0 : regs[reg_sel];

    // Combinational ALU & Control (zero latches)
    reg [31:0] alu_res;
    reg [31:0] wb_data;
    reg        reg_we;
    reg        dmem_we;
    reg        branch_taken;
    reg        is_jump;
    reg        is_jalr;
    reg        is_ebreak;

    localparam [6:0] OP_R      = 7'b0110011;
    localparam [6:0] OP_I_ALU  = 7'b0010011;
    localparam [6:0] OP_LOAD   = 7'b0000011;
    localparam [6:0] OP_STORE  = 7'b0100011;
    localparam [6:0] OP_BRANCH = 7'b1100011;
    localparam [6:0] OP_JAL    = 7'b1101111;
    localparam [6:0] OP_JALR   = 7'b1100111;
    localparam [6:0] OP_LUI    = 7'b0110111;
    localparam [6:0] OP_AUIPC  = 7'b0010111;
    localparam [6:0] OP_SYSTEM = 7'b1110011;

    wire [31:0] alu_b = (opcode == OP_R || opcode == OP_BRANCH) ? rs2_val :
                        (opcode == OP_STORE) ? imm_s : imm_i;
    wire [4:0]  shamt = alu_b[4:0];
    wire [31:0] dmem_rdata = dmem[alu_res[9:2]];

    always @(*) begin
        alu_res      = 32'h0000_0000;
        wb_data      = 32'h0000_0000;
        reg_we       = 1'b0;
        dmem_we      = 1'b0;
        branch_taken = 1'b0;
        is_jump      = 1'b0;
        is_jalr      = 1'b0;
        is_ebreak    = 1'b0;

        case (opcode)
            OP_R: begin
                reg_we = 1'b1;
                case (funct3)
                    3'b000: alu_res = (funct7[5]) ? (rs1_val - rs2_val) : (rs1_val + rs2_val);
                    3'b001: alu_res = rs1_val << rs2_val[4:0];
                    3'b010: alu_res = ($signed(rs1_val) < $signed(rs2_val)) ? 32'd1 : 32'd0;
                    3'b011: alu_res = (rs1_val < rs2_val) ? 32'd1 : 32'd0;
                    3'b100: alu_res = rs1_val ^ rs2_val;
                    3'b101: alu_res = (funct7[5]) ? ($signed(rs1_val) >>> rs2_val[4:0]) : (rs1_val >> rs2_val[4:0]);
                    3'b110: alu_res = rs1_val | rs2_val;
                    3'b111: alu_res = rs1_val & rs2_val;
                    default: alu_res = 32'h0;
                endcase
                wb_data = alu_res;
            end

            OP_I_ALU: begin
                reg_we = 1'b1;
                case (funct3)
                    3'b000: alu_res = rs1_val + imm_i;
                    3'b010: alu_res = ($signed(rs1_val) < $signed(imm_i)) ? 32'd1 : 32'd0;
                    3'b011: alu_res = (rs1_val < imm_i) ? 32'd1 : 32'd0;
                    3'b100: alu_res = rs1_val ^ imm_i;
                    3'b110: alu_res = rs1_val | imm_i;
                    3'b111: alu_res = rs1_val & imm_i;
                    3'b001: alu_res = rs1_val << shamt;
                    3'b101: alu_res = (funct7[5]) ? ($signed(rs1_val) >>> shamt) : (rs1_val >> shamt);
                    default: alu_res = 32'h0;
                endcase
                wb_data = alu_res;
            end

            OP_LOAD: begin
                alu_res = rs1_val + imm_i;
                reg_we  = 1'b1;
                case (funct3)
                    3'b000: wb_data = {{24{dmem_rdata[7]}}, dmem_rdata[7:0]};   // LB
                    3'b001: wb_data = {{16{dmem_rdata[15]}}, dmem_rdata[15:0]}; // LH
                    3'b010: wb_data = dmem_rdata;                               // LW
                    3'b100: wb_data = {24'h0, dmem_rdata[7:0]};                 // LBU
                    3'b101: wb_data = {16'h0, dmem_rdata[15:0]};                // LHU
                    default: wb_data = dmem_rdata;
                endcase
            end

            OP_STORE: begin
                alu_res = rs1_val + imm_s;
                dmem_we = 1'b1;
            end

            OP_BRANCH: begin
                alu_res = rs1_val - rs2_val;
                case (funct3)
                    3'b000: branch_taken = (rs1_val == rs2_val);
                    3'b001: branch_taken = (rs1_val != rs2_val);
                    3'b100: branch_taken = ($signed(rs1_val) < $signed(rs2_val));
                    3'b101: branch_taken = ($signed(rs1_val) >= $signed(rs2_val));
                    3'b110: branch_taken = (rs1_val < rs2_val);
                    3'b111: branch_taken = (rs1_val >= rs2_val);
                    default: branch_taken = 1'b0;
                endcase
            end

            OP_JAL: begin
                alu_res = pc_out + imm_j;
                wb_data = pc_out + 32'd4;
                reg_we  = 1'b1;
                is_jump = 1'b1;
            end

            OP_JALR: begin
                alu_res = (rs1_val + imm_i) & ~32'd1;
                wb_data = pc_out + 32'd4;
                reg_we  = 1'b1;
                is_jalr = 1'b1;
            end

            OP_LUI: begin
                alu_res = imm_u;
                wb_data = imm_u;
                reg_we  = 1'b1;
            end

            OP_AUIPC: begin
                alu_res = pc_out + imm_u;
                wb_data = pc_out + imm_u;
                reg_we  = 1'b1;
            end

            OP_SYSTEM: begin
                // EBREAK (0x00100073)
                if (instr_out == 32'h0010_0073)
                    is_ebreak = 1'b1;
            end

            default: begin
                alu_res = 32'h0;
            end
        endcase
    end

    assign alu_out = alu_res;

    wire [31:0] next_pc = is_jalr      ? alu_res :
                          is_jump      ? (pc_out + imm_j) :
                          branch_taken ? (pc_out + imm_b) :
                                         (pc_out + 32'd4);

    always @(posedge sysclk) begin
        if (imem_we) begin
            imem[imem_waddr] <= imem_wdata;
        end else if (rst_n) begin
            // Active-high reset when SW2 is pressed (HAL normalizes SW2 active-low -> 1)
            pc_out <= 32'h0000_0000;
            halted <= 1'b0;
        end else if (run_en && !halted) begin
            if (is_ebreak) begin
                halted <= 1'b1;
            end else begin
                pc_out <= next_pc;
                if (reg_we && rd != 5'd0)
                    regs[rd] <= wb_data;
                if (dmem_we)
                    dmem[alu_res[9:2]] <= rs2_val;
            end
        end
    end

    // On-board D12 RGB LED indicators
    assign ld4_r = halted;
    assign ld4_g = run_en && !halted;
    assign ld4_b = imem_we || alu_res[0];

endmodule
