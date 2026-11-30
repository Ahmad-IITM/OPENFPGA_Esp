use serde::{Deserialize, Serialize};

/// Severity level for structured IDE diagnostics.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DiagnosticSeverity {
    Error,
    Warning,
    Info,
}

/// Structured diagnostic item with optional source location for click-to-jump
/// and inline editor line highlighting.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DiagnosticItem {
    pub severity: DiagnosticSeverity,
    pub message: String,
    pub file_path: Option<String>,
    pub line: Option<usize>,
    pub column: Option<usize>,
    pub code: Option<String>,
}

/// Parse a `<file>:<line>[:<col>]` token from a string slice.
/// Handles Windows drive letters like `D:\proj\a.vhd:15:10` cleanly.
fn parse_file_line_col(token: &str) -> Option<(String, usize, Option<usize>)> {
    let trimmed = token.trim().trim_matches(|c| c == '(' || c == ')' || c == '\'' || c == '"');
    let parts: Vec<&str> = trimmed.rsplitn(3, ':').collect();
    // rsplitn(3, ':') yields [last, second_last, rest]
    if parts.len() == 3 {
        if let (Ok(col), Ok(line)) = (parts[0].parse::<usize>(), parts[1].parse::<usize>()) {
            if !parts[2].is_empty() && line > 0 {
                return Some((parts[2].to_string(), line, Some(col)));
            }
        }
        // Maybe `<file_with_drive>:<line>` where parts[1] is not a number
        if let Ok(line) = parts[0].parse::<usize>() {
            let file = format!("{}:{}", parts[2], parts[1]);
            if !file.is_empty() && line > 0 {
                return Some((file, line, None));
            }
        }
    }
    if parts.len() == 2 {
        if let Ok(line) = parts[0].parse::<usize>() {
            if !parts[1].is_empty() && line > 0 {
                return Some((parts[1].to_string(), line, None));
            }
        }
    }
    None
}

/// Parse GHDL, Yosys, and XDC error/warning lines into structured [`DiagnosticItem`]s.
pub fn parse_tool_diagnostics(output: &str, default_file: Option<&str>) -> Vec<DiagnosticItem> {
    let mut items = Vec::new();

    for raw_line in output.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }

        // 1. GHDL format: `<file>:<line>:<col>: [warning:|error:] <message>`
        if let Some((prefix, rest)) = split_ghdl_prefix(line) {
            if let Some((file, ln, col)) = parse_file_line_col(prefix) {
                let lower = rest.to_ascii_lowercase();
                let severity = if lower.starts_with("warning:") {
                    DiagnosticSeverity::Warning
                } else {
                    DiagnosticSeverity::Error
                };
                items.push(DiagnosticItem {
                    severity,
                    message: rest.trim().to_string(),
                    file_path: Some(file),
                    line: Some(ln),
                    column: col,
                    code: Some("GHDL".to_string()),
                });
                continue;
            }
        }

        // 2. Yosys ERROR / Warning formats:
        //    `ERROR: ... in <file>:<line>`
        //    `Warning: ... (<file>:<line>)`
        if line.starts_with("ERROR:") || line.starts_with("Warning:") {
            let is_err = line.starts_with("ERROR:");
            let severity = if is_err {
                DiagnosticSeverity::Error
            } else {
                DiagnosticSeverity::Warning
            };

            let mut file_path = default_file.map(ToString::to_string);
            let mut ln = None;
            let mut col = None;

            for word in line.split_whitespace() {
                if let Some((f, parsed_ln, parsed_col)) = parse_file_line_col(word) {
                    if f.contains('.') || f.contains('/') || f.contains('\\') {
                        file_path = Some(f);
                        ln = Some(parsed_ln);
                        col = parsed_col;
                        break;
                    }
                }
            }

            items.push(DiagnosticItem {
                severity,
                message: line.to_string(),
                file_path,
                line: ln,
                column: col,
                code: Some("YOSYS".to_string()),
            });
            continue;
        }

        // 3. XDC format: `L<line> [<port>]: <msg>` or `<file>:<line>: <msg>`
        if let Some(after_l) = line.strip_prefix('L') {
            if let Some(space_idx) = after_l.find(' ') {
                if let Ok(parsed_ln) = after_l[..space_idx].parse::<usize>() {
                    items.push(DiagnosticItem {
                        severity: DiagnosticSeverity::Error,
                        message: line.to_string(),
                        file_path: default_file.map(ToString::to_string),
                        line: Some(parsed_ln),
                        column: None,
                        code: Some("XDC".to_string()),
                    });
                }
            }
        }
    }

    items
}

fn split_ghdl_prefix(line: &str) -> Option<(&str, &str)> {
    // Find `: ` after `<file>:<line>:<col>:`
    let idx = line.find(": ")?;
    let prefix = &line[..idx];
    let rest = &line[idx + 2..];
    if prefix.contains(':') {
        Some((prefix, rest))
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_ghdl_error_and_warning_locations() {
        let log = r#"
rtl/my_counter.vhd:15:10: cannot match signal "c" with type std_logic
D:\Projects\alu.vhd:42:5: warning: unused signal "tmp"
"#;
        let diags = parse_tool_diagnostics(log, None);
        assert_eq!(diags.len(), 2);

        assert_eq!(diags[0].severity, DiagnosticSeverity::Error);
        assert_eq!(diags[0].file_path.as_deref(), Some("rtl/my_counter.vhd"));
        assert_eq!(diags[0].line, Some(15));
        assert_eq!(diags[0].column, Some(10));
        assert_eq!(diags[0].code.as_deref(), Some("GHDL"));

        assert_eq!(diags[1].severity, DiagnosticSeverity::Warning);
        assert_eq!(diags[1].file_path.as_deref(), Some("D:\\Projects\\alu.vhd"));
        assert_eq!(diags[1].line, Some(42));
        assert_eq!(diags[1].column, Some(5));
    }

    #[test]
    fn parses_yosys_error_and_warning_locations() {
        let log = r#"
ERROR: syntax error, unexpected TOK_ID in rtl/my_counter.sv:23
Warning: wire '\clk_unused' is assigned in a block at (rtl/top.v:88)
"#;
        let diags = parse_tool_diagnostics(log, None);
        assert_eq!(diags.len(), 2);

        assert_eq!(diags[0].severity, DiagnosticSeverity::Error);
        assert_eq!(diags[0].file_path.as_deref(), Some("rtl/my_counter.sv"));
        assert_eq!(diags[0].line, Some(23));
        assert_eq!(diags[0].code.as_deref(), Some("YOSYS"));

        assert_eq!(diags[1].severity, DiagnosticSeverity::Warning);
        assert_eq!(diags[1].file_path.as_deref(), Some("rtl/top.v"));
        assert_eq!(diags[1].line, Some(88));
    }

    #[test]
    fn parses_xdc_line_location_with_default_file() {
        let log = "L12 [ld[0]]: duplicate package pin assignment `R14`";
        let diags = parse_tool_diagnostics(log, Some("xdc/z720_s3.xdc"));
        assert_eq!(diags.len(), 1);
        assert_eq!(diags[0].severity, DiagnosticSeverity::Error);
        assert_eq!(diags[0].file_path.as_deref(), Some("xdc/z720_s3.xdc"));
        assert_eq!(diags[0].line, Some(12));
        assert_eq!(diags[0].code.as_deref(), Some("XDC"));
    }
}
