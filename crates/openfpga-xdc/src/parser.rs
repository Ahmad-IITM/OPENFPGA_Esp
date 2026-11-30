use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use thiserror::Error;

/// Errors produced while parsing an XDC constraint file.
#[derive(Debug, Error, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum XdcParseError {
    #[error("line {line}: unclosed brace or bracket in statement")]
    UnclosedDelimiter { line: usize },

    #[error("line {line}: missing target [get_ports ...] in `{command}`")]
    MissingPortTarget { line: usize, command: String },

    #[error("line {line}: malformed `set_property` statement: {reason}")]
    MalformedSetProperty { line: usize, reason: String },

    #[error("line {line}: malformed `create_clock` statement: {reason}")]
    MalformedCreateClock { line: usize, reason: String },

    #[error("line {line}: invalid clock period `{value}`")]
    InvalidClockPeriod { line: usize, value: String },
}

/// A parsed `set_property` constraint targeting a port.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SetPropertyStmt {
    pub line: usize,
    pub port_name: String,
    pub properties: HashMap<String, String>,
}

/// A parsed `create_clock` constraint targeting a port.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CreateClockStmt {
    pub line: usize,
    pub name: String,
    pub period_ns: f64,
    pub port_name: String,
}

/// A parsed XDC statement.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub enum XdcStatement {
    SetProperty(SetPropertyStmt),
    CreateClock(CreateClockStmt),
}

/// Parse an XDC constraint document into a list of structured statements.
///
/// Blank lines and `#` comments (full-line or trailing) are ignored.
pub fn parse_xdc(input: &str) -> Result<Vec<XdcStatement>, XdcParseError> {
    let mut statements = Vec::new();

    for (idx, raw_line) in input.lines().enumerate() {
        let line_num = idx + 1;
        let line = strip_comment(raw_line).trim();
        if line.is_empty() {
            continue;
        }

        if line.starts_with("set_property") {
            if line.contains("[current_design]") || line.contains("BITSTREAM.") {
                continue;
            }
            statements.push(XdcStatement::SetProperty(parse_set_property(
                line_num, line,
            )?));
        } else if line.starts_with("create_clock") {
            statements.push(XdcStatement::CreateClock(parse_create_clock(
                line_num, line,
            )?));
        }
    }

    Ok(statements)
}

/// Strip `#` comments from a line while respecting `{ ... }` and `"..."` blocks.
fn strip_comment(line: &str) -> &str {
    let mut in_quotes = false;
    let mut brace_depth = 0usize;

    for (i, ch) in line.char_indices() {
        match ch {
            '"' => in_quotes = !in_quotes,
            '{' if !in_quotes => brace_depth += 1,
            '}' if !in_quotes => brace_depth = brace_depth.saturating_sub(1),
            '#' if !in_quotes && brace_depth == 0 => return &line[..i],
            _ => {}
        }
    }

    line
}

/// Tokenize a Tcl-like XDC line, preserving `{ ... }` groups as single tokens
/// (without outer braces) and `[get_ports ...]` as a bracketed token.
fn tokenize_xdc(line_num: usize, line: &str) -> Result<Vec<String>, XdcParseError> {
    let mut tokens = Vec::new();
    let chars: Vec<char> = line.chars().collect();
    let mut i = 0;

    while i < chars.len() {
        while i < chars.len() && chars[i].is_whitespace() {
            i += 1;
        }
        if i >= chars.len() {
            break;
        }

        match chars[i] {
            '{' => {
                i += 1;
                let start = i;
                let mut depth = 1usize;
                while i < chars.len() && depth > 0 {
                    match chars[i] {
                        '{' => depth += 1,
                        '}' => depth -= 1,
                        _ => {}
                    }
                    if depth > 0 {
                        i += 1;
                    }
                }
                if depth != 0 {
                    return Err(XdcParseError::UnclosedDelimiter { line: line_num });
                }
                let content: String = chars[start..i].iter().collect();
                tokens.push(content.trim().to_string());
                i += 1; // skip closing '}'
            }
            '[' => {
                let start = i;
                let mut depth = 0usize;
                while i < chars.len() {
                    match chars[i] {
                        '[' => depth += 1,
                        ']' => {
                            depth -= 1;
                            if depth == 0 {
                                i += 1;
                                break;
                            }
                        }
                        _ => {}
                    }
                    i += 1;
                }
                if depth != 0 {
                    return Err(XdcParseError::UnclosedDelimiter { line: line_num });
                }
                let content: String = chars[start..i].iter().collect();
                tokens.push(content);
            }
            '"' => {
                i += 1;
                let start = i;
                while i < chars.len() && chars[i] != '"' {
                    i += 1;
                }
                if i >= chars.len() {
                    return Err(XdcParseError::UnclosedDelimiter { line: line_num });
                }
                let content: String = chars[start..i].iter().collect();
                tokens.push(content);
                i += 1;
            }
            _ => {
                let start = i;
                while i < chars.len()
                    && !chars[i].is_whitespace()
                    && chars[i] != '['
                    && chars[i] != '{'
                {
                    i += 1;
                }
                let content: String = chars[start..i].iter().collect();
                tokens.push(content);
            }
        }
    }

    Ok(tokens)
}

/// Extract port name from a `[get_ports { PORT }]` or `[get_ports PORT]` token.
fn extract_get_ports(token: &str) -> Option<String> {
    let trimmed = token.trim();
    let inner = trimmed.strip_prefix('[')?.strip_suffix(']')?.trim();
    let rest = inner.strip_prefix("get_ports")?.trim();
    let port = if rest.starts_with('{') && rest.ends_with('}') {
        rest[1..rest.len() - 1].trim()
    } else {
        rest
    };

    if port.is_empty() {
        None
    } else {
        Some(port.to_string())
    }
}

fn parse_set_property(line_num: usize, line: &str) -> Result<SetPropertyStmt, XdcParseError> {
    let tokens = tokenize_xdc(line_num, line)?;
    let port_token = tokens
        .iter()
        .find(|t| t.starts_with("[get_ports"))
        .ok_or_else(|| XdcParseError::MissingPortTarget {
            line: line_num,
            command: "set_property".to_string(),
        })?;

    let port_name = extract_get_ports(port_token).ok_or_else(|| {
        XdcParseError::MalformedSetProperty {
            line: line_num,
            reason: "empty port name in get_ports".to_string(),
        }
    })?;

    let mut properties = HashMap::new();
    let args: Vec<&str> = tokens
        .iter()
        .skip(1)
        .filter(|t| !t.starts_with("[get_ports"))
        .map(String::as_str)
        .collect();

    if args.first() == Some(&"-dict") {
        let dict_body = args.get(1).ok_or_else(|| {
            XdcParseError::MalformedSetProperty {
                line: line_num,
                reason: "missing dictionary body after `-dict`".to_string(),
            }
        })?;
        let pairs: Vec<&str> = dict_body.split_whitespace().collect();
        if pairs.len() < 2 || pairs.len() % 2 != 0 {
            return Err(XdcParseError::MalformedSetProperty {
                line: line_num,
                reason: "odd number of key/value tokens in `-dict`".to_string(),
            });
        }
        for chunk in pairs.chunks_exact(2) {
            properties.insert(chunk[0].to_string(), chunk[1].to_string());
        }
    } else if args.len() == 2 {
        properties.insert(args[0].to_string(), args[1].to_string());
    } else {
        return Err(XdcParseError::MalformedSetProperty {
            line: line_num,
            reason: "expected `-dict { ... }` or `<KEY> <VALUE>`".to_string(),
        });
    }

    Ok(SetPropertyStmt {
        line: line_num,
        port_name,
        properties,
    })
}

fn parse_create_clock(line_num: usize, line: &str) -> Result<CreateClockStmt, XdcParseError> {
    let tokens = tokenize_xdc(line_num, line)?;
    let port_token = tokens
        .iter()
        .find(|t| t.starts_with("[get_ports"))
        .ok_or_else(|| XdcParseError::MissingPortTarget {
            line: line_num,
            command: "create_clock".to_string(),
        })?;

    let port_name = extract_get_ports(port_token).ok_or_else(|| {
        XdcParseError::MalformedCreateClock {
            line: line_num,
            reason: "empty port name in get_ports".to_string(),
        }
    })?;

    let mut name: Option<String> = None;
    let mut period_ns: Option<f64> = None;

    let mut i = 1;
    while i < tokens.len() {
        match tokens[i].as_str() {
            "-name" => {
                i += 1;
                let val = tokens.get(i).ok_or_else(|| {
                    XdcParseError::MalformedCreateClock {
                        line: line_num,
                        reason: "missing value after `-name`".to_string(),
                    }
                })?;
                name = Some(val.clone());
            }
            "-period" => {
                i += 1;
                let val = tokens.get(i).ok_or_else(|| {
                    XdcParseError::MalformedCreateClock {
                        line: line_num,
                        reason: "missing value after `-period`".to_string(),
                    }
                })?;
                let parsed: f64 = val.parse().map_err(|_| XdcParseError::InvalidClockPeriod {
                    line: line_num,
                    value: val.clone(),
                })?;
                if !parsed.is_finite() || parsed <= 0.0 {
                    return Err(XdcParseError::InvalidClockPeriod {
                        line: line_num,
                        value: val.clone(),
                    });
                }
                period_ns = Some(parsed);
            }
            _ => {}
        }
        i += 1;
    }

    let period_ns = period_ns.ok_or_else(|| XdcParseError::MalformedCreateClock {
        line: line_num,
        reason: "missing `-period <NS>`".to_string(),
    })?;

    let name = name.unwrap_or_else(|| port_name.clone());

    Ok(CreateClockStmt {
        line: line_num,
        name,
        period_ns,
        port_name,
    })
}
