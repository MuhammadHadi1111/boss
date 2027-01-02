#define _POSIX_C_SOURCE 200809L
#define _DEFAULT_SOURCE
#include "boss_runtime.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdarg.h>
#include <math.h>
#include <stdint.h>
#include <ctype.h>
#include <errno.h>

/* Arena memory. Everything is freed at exit. */
typedef struct AChunk {
  struct AChunk *next;
  size_t used;
  size_t cap;
} AChunk;

static AChunk *a_head = NULL;

static size_t a_header(void) {
  return ((sizeof(AChunk) + 15) / 16) * 16;
}

void *b_alloc(size_t n) {
  n = (n + 15) & ~(size_t)15;
  if (n == 0) n = 16;
  if (a_head == NULL || a_head->used + n > a_head->cap) {
    size_t want = n > 65536 ? n : 65536;
    AChunk *c = (AChunk *)malloc(a_header() + want);
    if (c == NULL) {
      fprintf(stderr, "Boss error E050\nOut of memory.\nWhat to do: Use smaller values or fewer values.\n");
      exit(1);
    }
    c->next = a_head;
    c->used = 0;
    c->cap = want;
    a_head = c;
  }
  char *p = (char *)a_head + a_header() + a_head->used;
  a_head->used += n;
  memset(p, 0, n);
  return p;
}

char *b_memdup(const char *s, size_t n) {
  char *p = (char *)b_alloc(n + 1);
  if (n > 0) memcpy(p, s, n);
  p[n] = '\0';
  return p;
}

void b_buf_init(BBuf *b) {
  b->data = NULL;
  b->len = 0;
  b->cap = 0;
}

static void buf_reserve(BBuf *b, size_t extra) {
  if (b->len + extra + 1 <= b->cap) return;
  size_t cap = b->cap == 0 ? 64 : b->cap;
  while (cap < b->len + extra + 1) cap *= 2;
  char *next = (char *)b_alloc(cap);
  if (b->len > 0) memcpy(next, b->data, b->len);
  b->data = next;
  b->cap = cap;
}

void b_buf_add(BBuf *b, const char *s, size_t n) {
  if (n == 0) return;
  buf_reserve(b, n);
  memcpy(b->data + b->len, s, n);
  b->len += n;
}

void b_buf_adds(BBuf *b, const char *s) {
  b_buf_add(b, s, strlen(s));
}

void b_buf_addc(BBuf *b, char c) {
  buf_reserve(b, 1);
  b->data[b->len] = c;
  b->len += 1;
}

BValue b_buf_value(BBuf *b) {
  if (b->data == NULL) {
    b->data = (char *)b_alloc(1);
    b->cap = 1;
  }
  b->data[b->len] = '\0';
  BStr *s = (BStr *)b_alloc(sizeof(BStr));
  s->len = (int)b->len;
  s->data = b->data;
  BValue v;
  v.tag = T_STR;
  v.as.str = s;
  return v;
}

/* Sources for error messages. */
typedef struct Src {
  const char *name;
  int nlines;
  const char **lines;
} Src;

static Src *b_sources = NULL;
static int b_nsources = 0;
static int b_capsources = 0;

void b_add_source(int id, const char *name, int nlines, const char **lines) {
  if (id < 0) return;
  if (id >= b_capsources) {
    int cap = id + 8;
    Src *next = (Src *)realloc(b_sources, sizeof(Src) * (size_t)cap);
    if (next == NULL) return;
    for (int i = b_capsources; i < cap; i += 1) {
      next[i].name = NULL;
      next[i].nlines = 0;
      next[i].lines = NULL;
    }
    b_sources = next;
    b_capsources = cap;
  }
  b_sources[id].name = b_memdup(name, strlen(name));
  b_sources[id].nlines = nlines;
  b_sources[id].lines = lines;
  if (id + 1 > b_nsources) b_nsources = id + 1;
}

static const char *source_name(int file) {
  if (file >= 0 && file < b_nsources && b_sources[file].name != NULL) return b_sources[file].name;
  return "program";
}

/* Errors and try/catch. */
typedef struct {
  char *message;
  char *hint;
  char *code;
  char *kind;
  int file;
  int line;
  int col;
  int active;
} BErr;

static BErr b_error;
BHandler *b_handlers = NULL;

static const char *code_for_kind(const char *kind) {
  if (strcmp(kind, "call") == 0) return "E040";
  if (strcmp(kind, "type") == 0) return "E030";
  if (strcmp(kind, "file") == 0) return "E060";
  if (strcmp(kind, "test") == 0) return "E080";
  return "E050";
}

void b_report_error(void) {
  fflush(stdout);
  if (!b_error.active) {
    fprintf(stderr, "Boss error E050\nSomething went wrong.\nWhat to do: Check the program and try again.\n");
    return;
  }
  const char *file = source_name(b_error.file);
  int line = b_error.line > 0 ? b_error.line : 1;
  int col = b_error.col > 0 ? b_error.col : 1;
  fprintf(stderr, "Boss error %s in %s at line %d, column %d\n", b_error.code, file, line, col);
  if (b_error.file >= 0 && b_error.file < b_nsources &&
      b_sources[b_error.file].lines != NULL &&
      line >= 1 && line <= b_sources[b_error.file].nlines) {
    const char *text = b_sources[b_error.file].lines[line - 1];
    BBuf shown;
    b_buf_init(&shown);
    for (const char *p = text; *p; p += 1) {
      if (*p == '\t') b_buf_adds(&shown, "  ");
      else b_buf_addc(&shown, *p);
    }
    b_buf_addc(&shown, '\0');
    fprintf(stderr, "%4d | %s\n", line, shown.data);
    BBuf before;
    b_buf_init(&before);
    int limit = col - 1;
    for (int i = 0; i < limit && text[i] != '\0'; i += 1) {
      if (text[i] == '\t') b_buf_adds(&before, "  ");
      else b_buf_addc(&before, text[i]);
    }
    b_buf_addc(&before, '\0');
    fprintf(stderr, "     | ");
    for (size_t i = 0; i < before.len; i += 1) fputc(' ', stderr);
    fprintf(stderr, "^\n");
  }
  fprintf(stderr, "%s\n", b_error.message ? b_error.message : "Something went wrong.");
  fprintf(stderr, "What to do: %s\n", b_error.hint ? b_error.hint : "Read the message and check this line.");
}

void b_fail(const char *message, const char *hint, BLoc loc, const char *kind) {
  b_error.message = b_memdup(message, strlen(message));
  b_error.hint = b_memdup(hint, strlen(hint));
  b_error.kind = b_memdup(kind, strlen(kind));
  b_error.code = b_memdup(code_for_kind(kind), strlen(code_for_kind(kind)));
  b_error.file = loc.file;
  b_error.line = loc.line;
  b_error.col = loc.col;
  b_error.active = 1;
  if (b_handlers != NULL) {
    BHandler *h = b_handlers;
    b_handlers = h->prev;
    longjmp(h->buf, 1);
  }
  b_report_error();
  exit(1);
}

static void failf(BLoc loc, const char *kind, const char *hint, const char *fmt, ...) {
  char buf[2048];
  va_list ap;
  va_start(ap, fmt);
  vsnprintf(buf, sizeof(buf), fmt, ap);
  va_end(ap);
  b_fail(buf, hint, loc, kind);
}

int b_try_push(BHandler *h) {
  h->prev = b_handlers;
  b_handlers = h;
  return setjmp(h->buf);
}

void b_try_pop(void) {
  if (b_handlers != NULL) b_handlers = b_handlers->prev;
}

void b_try_pop_n(int n) {
  for (int i = 0; i < n; i += 1) b_try_pop();
}

const char *b_type_of(BValue v) {
  switch (v.tag) {
    case T_NULL: return "nothing";
    case T_NUM: return "number";
    case T_BOOL: return "boolean";
    case T_STR: return "text";
    case T_LIST: return "list";
    case T_MAP: return "map";
    case T_FUNC: return "function";
    default: return "value";
  }
}

BValue b_null(void) {
  BValue v;
  v.tag = T_NULL;
  v.as.num = 0;
  return v;
}

BValue b_undef(void) {
  BValue v;
  v.tag = T_UNDEF;
  v.as.num = 0;
  return v;
}

BValue b_bool(int x) {
  BValue v;
  v.tag = T_BOOL;
  v.as.b = x ? 1 : 0;
  return v;
}

BValue b_num(double x) {
  BValue v;
  v.tag = T_NUM;
  v.as.num = (x == 0.0) ? 0.0 : x;
  return v;
}

BValue b_str_n(const char *s, int len) {
  BStr *str = (BStr *)b_alloc(sizeof(BStr));
  str->len = len;
  str->data = b_memdup(s, (size_t)len);
  BValue v;
  v.tag = T_STR;
  v.as.str = str;
  return v;
}

BValue b_str(const char *s) {
  return b_str_n(s, (int)strlen(s));
}

BList *b_need_list(BValue v, const char *fn, const char *param, BLoc loc);

BValue b_list_new(void) {
  BList *list = (BList *)b_alloc(sizeof(BList));
  list->len = 0;
  list->cap = 0;
  list->items = NULL;
  BValue v;
  v.tag = T_LIST;
  v.as.list = list;
  return v;
}

void b_list_add(BList *list, BValue v) {
  if (list->len == list->cap) {
    int cap = list->cap == 0 ? 4 : list->cap * 2;
    BValue *next = (BValue *)b_alloc(sizeof(BValue) * (size_t)cap);
    if (list->len > 0) memcpy(next, list->items, sizeof(BValue) * (size_t)list->len);
    list->items = next;
    list->cap = cap;
  }
  list->items[list->len] = v;
  list->len += 1;
}

BValue b_map_new(void) {
  BMap *m = (BMap *)b_alloc(sizeof(BMap));
  m->len = 0;
  m->cap = 0;
  m->entries = NULL;
  BValue v;
  v.tag = T_MAP;
  v.as.map = m;
  return v;
}

int b_map_find(BMap *m, const char *key, int klen) {
  for (int i = 0; i < m->len; i += 1) {
    if (m->entries[i].klen == klen && (klen == 0 || memcmp(m->entries[i].key, key, (size_t)klen) == 0)) {
      return i;
    }
  }
  return -1;
}

void b_map_put_n(BMap *m, const char *key, int klen, BValue v) {
  int idx = b_map_find(m, key, klen);
  if (idx >= 0) {
    m->entries[idx].value = v;
    return;
  }
  if (m->len == m->cap) {
    int cap = m->cap == 0 ? 4 : m->cap * 2;
    BEntry *next = (BEntry *)b_alloc(sizeof(BEntry) * (size_t)cap);
    if (m->len > 0) memcpy(next, m->entries, sizeof(BEntry) * (size_t)m->len);
    m->entries = next;
    m->cap = cap;
  }
  BEntry *e = &m->entries[m->len];
  e->key = b_memdup(key, (size_t)klen);
  e->klen = klen;
  e->value = v;
  m->len += 1;
}

void b_map_put(BMap *m, const char *key, BValue v) {
  b_map_put_n(m, key, (int)strlen(key), v);
}

BValue b_list_lit(int n, BValue *items) {
  BValue v = b_list_new();
  for (int i = 0; i < n; i += 1) b_list_add(v.as.list, items[i]);
  return v;
}

BValue b_map_make(int n, const char **keys, BValue *vals, BLoc loc) {
  BValue v = b_map_new();
  BMap *m = v.as.map;
  for (int i = 0; i < n; i += 1) {
    int klen = (int)strlen(keys[i]);
    if (b_map_find(m, keys[i], klen) >= 0) {
      failf(loc, "runtime", "Use each map key one time.", "The map key '%s' is used twice.", keys[i]);
    }
    if (m->len == m->cap) {
      int cap = m->cap == 0 ? 4 : m->cap * 2;
      BEntry *next = (BEntry *)b_alloc(sizeof(BEntry) * (size_t)cap);
      if (m->len > 0) memcpy(next, m->entries, sizeof(BEntry) * (size_t)m->len);
      m->entries = next;
      m->cap = cap;
    }
    BEntry *e = &m->entries[m->len];
    e->key = b_memdup(keys[i], (size_t)klen);
    e->klen = klen;
    e->value = vals[i];
    m->len += 1;
  }
  return v;
}

BValue b_func(BossFn fn, const char *name, int params, int required) {
  BFunc *f = (BFunc *)b_alloc(sizeof(BFunc));
  f->fn = fn;
  f->name = name;
  f->params = params;
  f->required = required;
  BValue v;
  v.tag = T_FUNC;
  v.as.func = f;
  return v;
}

const char *b_type_of(BValue v);

static const char *article(const char *type) {
  if (strcmp(type, "number") == 0 || strcmp(type, "boolean") == 0 ||
      strcmp(type, "list") == 0 || strcmp(type, "map") == 0 ||
      strcmp(type, "function") == 0 || strcmp(type, "module") == 0) {
    static char buf[64];
    snprintf(buf, sizeof(buf), "a %s", type);
    return buf;
  }
  return type;
}

/* Number formatting that follows JavaScript Number to text. */
void b_format_number(double n, char *buf, size_t cap) {
  if (n == 0.0) {
    snprintf(buf, cap, "0");
    return;
  }
  double mag = fabs(n);
  if (mag >= 1e-6 && mag < 1e21) {
    for (int p = 0; p <= 17; p += 1) {
      snprintf(buf, cap, "%.*f", p, n);
      if (strtod(buf, NULL) == n) {
        if (p > 0) {
          size_t len = strlen(buf);
          while (len > 0 && buf[len - 1] == '0') len -= 1;
          if (len > 0 && buf[len - 1] == '.') len -= 1;
          buf[len] = '\0';
        }
        return;
      }
    }
  }
  for (int p = 15; p <= 17; p += 1) {
    snprintf(buf, cap, "%.*g", p, n);
    if (strtod(buf, NULL) == n) break;
  }
  char *e = strchr(buf, 'e');
  if (e != NULL) {
    char sign = e[1];
    char *digits = e + 2;
    while (digits[0] == '0' && digits[1] != '\0') digits += 1;
    if (sign == '+') {
      memmove(e + 1, digits, strlen(digits) + 1);
    } else {
      char rest[64];
      snprintf(rest, sizeof(rest), "%s", digits);
      e[1] = '-';
      memcpy(e + 2, rest, strlen(rest) + 1);
    }
  }
}

BValue b_num_to_str(double n) {
  char buf[64];
  b_format_number(n, buf, sizeof(buf));
  return b_str(buf);
}

static void json_escape_into(BBuf *b, const char *s, int len) {
  b_buf_addc(b, '"');
  for (int i = 0; i < len; i += 1) {
    unsigned char c = (unsigned char)s[i];
    if (c == '"') b_buf_adds(b, "\\\"");
    else if (c == '\\') b_buf_adds(b, "\\\\");
    else if (c == '\b') b_buf_adds(b, "\\b");
    else if (c == '\f') b_buf_adds(b, "\\f");
    else if (c == '\n') b_buf_adds(b, "\\n");
    else if (c == '\r') b_buf_adds(b, "\\r");
    else if (c == '\t') b_buf_adds(b, "\\t");
    else if (c < 0x20) {
      char tmp[8];
      snprintf(tmp, sizeof(tmp), "\\u%04x", c);
      b_buf_adds(b, tmp);
    } else {
      b_buf_addc(b, (char)c);
    }
  }
  b_buf_addc(b, '"');
}

static void repr_into(BBuf *b, BValue v, const void **seen, int *nseen) {
  switch (v.tag) {
    case T_NULL:
      b_buf_adds(b, "null");
      return;
    case T_UNDEF:
      b_buf_adds(b, "null");
      return;
    case T_BOOL:
      b_buf_adds(b, v.as.b ? "true" : "false");
      return;
    case T_NUM: {
      char buf[64];
      b_format_number(v.as.num, buf, sizeof(buf));
      b_buf_adds(b, buf);
      return;
    }
    case T_STR:
      json_escape_into(b, v.as.str->data, v.as.str->len);
      return;
    case T_FUNC:
      b_buf_adds(b, "<function ");
      b_buf_adds(b, v.as.func->name ? v.as.func->name : "anonymous");
      b_buf_addc(b, '>');
      return;
    case T_LIST: {
      const void *p = (const void *)v.as.list;
      for (int i = 0; i < *nseen; i += 1) {
        if (seen[i] == p) {
          b_buf_adds(b, "[loop]");
          return;
        }
      }
      if (*nseen < 256) seen[(*nseen)++] = p;
      b_buf_addc(b, '[');
      for (int i = 0; i < v.as.list->len; i += 1) {
        if (i > 0) b_buf_adds(b, ", ");
        repr_into(b, v.as.list->items[i], seen, nseen);
      }
      b_buf_addc(b, ']');
      if (*nseen > 0 && *nseen < 256) *nseen -= 1;
      return;
    }
    case T_MAP: {
      const void *p = (const void *)v.as.map;
      for (int i = 0; i < *nseen; i += 1) {
        if (seen[i] == p) {
          b_buf_adds(b, "{loop}");
          return;
        }
      }
      if (*nseen < 256) seen[(*nseen)++] = p;
      b_buf_addc(b, '{');
      for (int i = 0; i < v.as.map->len; i += 1) {
        if (i > 0) b_buf_adds(b, ", ");
        BEntry *e = &v.as.map->entries[i];
        json_escape_into(b, e->key, e->klen);
        b_buf_adds(b, ": ");
        repr_into(b, e->value, seen, nseen);
      }
      b_buf_addc(b, '}');
      if (*nseen > 0 && *nseen < 256) *nseen -= 1;
      return;
    }
    default:
      b_buf_adds(b, "null");
      return;
  }
}

BValue b_repr(BValue v) {
  BBuf b;
  b_buf_init(&b);
  const void *seen[256];
  int nseen = 0;
  repr_into(&b, v, seen, &nseen);
  return b_buf_value(&b);
}

BValue b_to_text(BValue v, BLoc loc) {
  if (v.tag == T_STR) return v;
  if (v.tag == T_FUNC) {
    b_fail("A function cannot be turned into text.",
           "Call the function first, or print it with print.", loc, "type");
  }
  return b_repr(v);
}

static int deep_equal_into(BValue a, BValue b, const void **seen, int depth) {
  if (a.tag != b.tag) return 0;
  switch (a.tag) {
    case T_NULL:
    case T_UNDEF:
      return 1;
    case T_NUM:
      return a.as.num == b.as.num;
    case T_BOOL:
      return a.as.b == b.as.b;
    case T_STR:
      if (a.as.str->len != b.as.str->len) return 0;
      return memcmp(a.as.str->data, b.as.str->data, (size_t)a.as.str->len) == 0;
    case T_FUNC:
      return a.as.func == b.as.func;
    case T_LIST: {
      if (a.as.list == b.as.list) return 1;
      if (depth > 200) return 1;
      if (a.as.list->len != b.as.list->len) return 0;
      for (int i = 0; i < a.as.list->len; i += 1) {
        if (!deep_equal_into(a.as.list->items[i], b.as.list->items[i], seen, depth + 1)) return 0;
      }
      (void)seen;
      return 1;
    }
    case T_MAP: {
      if (a.as.map == b.as.map) return 1;
      if (depth > 200) return 1;
      if (a.as.map->len != b.as.map->len) return 0;
      for (int i = 0; i < a.as.map->len; i += 1) {
        BEntry *e = &a.as.map->entries[i];
        int idx = b_map_find(b.as.map, e->key, e->klen);
        if (idx < 0) return 0;
        if (!deep_equal_into(e->value, b.as.map->entries[idx].value, seen, depth + 1)) return 0;
      }
      return 1;
    }
    default:
      return 0;
  }
}

int b_deep_equal(BValue a, BValue b) {
  const void *seen[1];
  return deep_equal_into(a, b, seen, 0);
}

/* Checks. */
BValue b_need_bool(BValue v, BLoc loc) {
  if (v.tag != T_BOOL) {
    failf(loc, "type", "Use a comparison, like count > 0, or a boolean name.",
          "This value must be true or false, but it is %s.", b_type_of(v));
  }
  return v;
}

BValue b_check_hint(BValue v, const char *hint, BLoc loc, const char *what, const char *fix) {
  if (hint == NULL || strcmp(hint, "any") == 0) return v;
  const char *actual = b_type_of(v);
  if (strcmp(actual, hint) != 0) {
    failf(loc, "type", fix, "%s %s.", what, actual);
  }
  return v;
}

void b_check_param(BValue v, const char *hint, const char *param, const char *fn, BLoc loc) {
  if (hint == NULL || strcmp(hint, "any") == 0) return;
  const char *actual = b_type_of(v);
  if (strcmp(actual, hint) != 0) {
    char art[64];
    snprintf(art, sizeof(art), "%s", article(hint));
    char fix[256];
    snprintf(fix, sizeof(fix), "Pass %s value to '%s', or change the hint.", art, param);
    failf(loc, "type", fix,
          "The parameter '%s' of function '%s' needs %s, but it got %s.",
          param, fn, art, actual);
  }
}

void b_check_return(BValue v, const char *hint, const char *fn, BLoc loc) {
  if (hint == NULL || strcmp(hint, "any") == 0) return;
  const char *actual = b_type_of(v);
  if (strcmp(actual, hint) != 0) {
    failf(loc, "type", "Return the right type, or change the returns hint.",
          "The function '%s' must return %s, but it returned %s.", fn, article(hint), actual);
  }
}

void b_need_arg(BValue v, const char *fn, const char *param, BLoc loc) {
  if (v.tag != T_UNDEF) return;
  failf(loc, "call", "Pass it by position, or write the name = value form.",
        "The function '%s' needs an argument for '%s'.", fn, param);
}

void b_fail_extra_args(const char *fn, int want, int got, BLoc loc) {
  if (want == 0) {
    failf(loc, "call", "Remove the extra value, or check the function.",
          "The function '%s' takes no arguments, but it got %d.", fn, got);
  }
  failf(loc, "call", "Remove the extra value, or check the function.",
        "The function '%s' takes %d argument%s, but it got %d.",
        fn, want, want == 1 ? "" : "s", got);
}

BStr *b_need_str(BValue v, const char *fn, const char *param, BLoc loc) {
  if (v.tag == T_STR) return v.as.str;
  char fix[160];
  snprintf(fix, sizeof(fix), "Pass text in quotes for '%s'.", param);
  failf(loc, "type", fix, "%s needs text for '%s', but it got %s.", fn, param, b_type_of(v));
  return NULL;
}

double b_need_number(BValue v, const char *fn, const char *param, BLoc loc) {
  if (v.tag == T_NUM && isfinite(v.as.num)) return v.as.num;
  char fix[160];
  snprintf(fix, sizeof(fix), "Pass a number for '%s'.", param);
  failf(loc, "type", fix, "%s needs a number for '%s', but it got %s.", fn, param, b_type_of(v));
  return 0;
}

double b_need_whole(BValue v, const char *fn, const char *param, BLoc loc) {
  double n = b_need_number(v, fn, param, loc);
  if (n != floor(n) || !isfinite(n)) {
    char numbuf[64];
    b_format_number(v.as.num, numbuf, sizeof(numbuf));
    char fix[160];
    snprintf(fix, sizeof(fix), "Pass a whole number for '%s'.", param);
    failf(loc, "type", fix, "%s needs a whole number for '%s', but it got %s.", fn, param, numbuf);
  }
  return n;
}

BList *b_need_list(BValue v, const char *fn, const char *param, BLoc loc) {
  if (v.tag == T_LIST) return v.as.list;
  char fix[160];
  snprintf(fix, sizeof(fix), "Pass a list for '%s', like [1, 2, 3].", param);
  failf(loc, "type", fix, "%s needs a list for '%s', but it got %s.", fn, param, b_type_of(v));
  return NULL;
}

BMap *b_need_map(BValue v, const char *fn, const char *param, BLoc loc) {
  if (v.tag == T_MAP) return v.as.map;
  char fix[160];
  snprintf(fix, sizeof(fix), "Pass a map for '%s', like {name: \"Mina\"}.", param);
  failf(loc, "type", fix, "%s needs a map for '%s', but it got %s.", fn, param, b_type_of(v));
  return NULL;
}

int b_need_bool_val(BValue v, const char *fn, const char *param, BLoc loc) {
  if (v.tag == T_BOOL) return v.as.b;
  char fix[160];
  snprintf(fix, sizeof(fix), "Pass true or false for '%s'.", param);
  failf(loc, "type", fix, "%s needs true or false for '%s', but it got %s.", fn, param, b_type_of(v));
  return 0;
}

BFunc *b_need_function(BValue v, const char *fn, const char *param, BLoc loc) {
  if (v.tag == T_FUNC) return v.as.func;
  char fix[160];
  snprintf(fix, sizeof(fix), "Pass a function, like function(item) ... end.");
  failf(loc, "type", fix, "%s needs a function for '%s', but it got %s.", fn, param, b_type_of(v));
  return NULL;
}

/* Arithmetic and comparison. */
static double check_finite_num(double n, BLoc loc) {
  if (!isfinite(n)) {
    b_fail("This number is too large to use.", "Use smaller numbers.", loc, "runtime");
  }
  if (n == 0.0) n = 0.0;
  return n;
}

BValue b_add(BValue a, BValue b, BLoc loc) {
  if (a.tag == T_NUM && b.tag == T_NUM) {
    return b_num(check_finite_num(a.as.num + b.as.num, loc));
  }
  if (a.tag == T_STR && b.tag == T_STR) {
    BBuf out;
    b_buf_init(&out);
    b_buf_add(&out, a.as.str->data, (size_t)a.as.str->len);
    b_buf_add(&out, b.as.str->data, (size_t)b.as.str->len);
    return b_buf_value(&out);
  }
  failf(loc, "type", "Use number(\"5\") to make a number, or text.of(10) + \"5\" to join text.",
        "'+' needs two numbers or two texts. It got %s and %s.", b_type_of(a), b_type_of(b));
  return b_null();
}

static void need_two_numbers(const char *op, BValue a, BValue b, BLoc loc) {
  if (a.tag != T_NUM || b.tag != T_NUM) {
    failf(loc, "type", "Use number values with '%s'.", "'%s' needs numbers. It got %s and %s.",
          op, b_type_of(a), b_type_of(b));
  }
}

BValue b_sub(BValue a, BValue b, BLoc loc) {
  need_two_numbers("-", a, b, loc);
  return b_num(check_finite_num(a.as.num - b.as.num, loc));
}

BValue b_mul(BValue a, BValue b, BLoc loc) {
  need_two_numbers("*", a, b, loc);
  return b_num(check_finite_num(a.as.num * b.as.num, loc));
}

BValue b_div(BValue a, BValue b, BLoc loc) {
  need_two_numbers("/", a, b, loc);
  if (b.as.num == 0) {
    b_fail("You cannot divide by zero.", "Change the right side so it is not 0.", loc, "runtime");
  }
  return b_num(check_finite_num(a.as.num / b.as.num, loc));
}

BValue b_mod(BValue a, BValue b, BLoc loc) {
  need_two_numbers("%", a, b, loc);
  if (b.as.num == 0) {
    b_fail("You cannot take a remainder with zero.", "Change the right side so it is not 0.", loc, "runtime");
  }
  return b_num(check_finite_num(fmod(a.as.num, b.as.num), loc));
}

BValue b_eq(BValue a, BValue b) {
  return b_bool(b_deep_equal(a, b));
}

BValue b_ne(BValue a, BValue b) {
  return b_bool(!b_deep_equal(a, b));
}

static int compare_values(const char *op, BValue a, BValue b, BLoc loc, int *ok) {
  *ok = 1;
  if (a.tag == T_NUM && b.tag == T_NUM) {
    return a.as.num < b.as.num ? -1 : (a.as.num > b.as.num ? 1 : 0);
  }
  if (a.tag == T_STR && b.tag == T_STR) {
    int c = strcmp(a.as.str->data, b.as.str->data);
    return c < 0 ? -1 : (c > 0 ? 1 : 0);
  }
  *ok = 0;
  failf(loc, "type", "Compare two values of the same type.",
        "'%s' needs two numbers or two texts. It got %s and %s.", op, b_type_of(a), b_type_of(b));
  return 0;
}

BValue b_lt(BValue a, BValue b, BLoc loc) {
  int ok;
  int c = compare_values("<", a, b, loc, &ok);
  return b_bool(c < 0);
}

BValue b_le(BValue a, BValue b, BLoc loc) {
  int ok;
  int c = compare_values("<=", a, b, loc, &ok);
  return b_bool(c <= 0);
}

BValue b_gt(BValue a, BValue b, BLoc loc) {
  int ok;
  int c = compare_values(">", a, b, loc, &ok);
  return b_bool(c > 0);
}

BValue b_ge(BValue a, BValue b, BLoc loc) {
  int ok;
  int c = compare_values(">=", a, b, loc, &ok);
  return b_bool(c >= 0);
}

BValue b_neg(BValue v, BLoc loc) {
  if (v.tag != T_NUM) {
    failf(loc, "type", "Use '-' only with a number.", "'-' needs a number, but this value is %s.", b_type_of(v));
  }
  return b_num(check_finite_num(-v.as.num, loc));
}

BValue b_not(BValue v, BLoc loc) {
  BValue b = b_need_bool(v, loc);
  return b_bool(!b.as.b);
}

/* UTF-8 helpers. */
int b_utf8_len(const char *s, int n) {
  int count = 0;
  for (int i = 0; i < n; i += 1) {
    if (((unsigned char)s[i] & 0xC0) != 0x80) count += 1;
  }
  return count;
}

int b_utf8_offset(const char *s, int n, int cp) {
  int count = 0;
  int i = 0;
  while (i < n) {
    if (count == cp) return i;
    i += 1;
    while (i < n && ((unsigned char)s[i] & 0xC0) == 0x80) i += 1;
    count += 1;
  }
  return n;
}

int b_utf8_count_prefix(const char *s, int n) {
  int count = 0;
  for (int i = 0; i < n; i += 1) {
    if (((unsigned char)s[i] & 0xC0) != 0x80) count += 1;
  }
  return count;
}

/* Properties and indexes. */
BValue b_prop(BValue obj, const char *key, BLoc loc) {
  if (obj.tag == T_MAP) {
    int idx = b_map_find(obj.as.map, key, (int)strlen(key));
    if (idx >= 0) return obj.as.map->entries[idx].value;
    failf(loc, "runtime", "Use map.get(map, \"key\", default) if the key may be missing.",
          "The map has no key '%s'.", key);
  }
  failf(loc, "type", "Use a map, or use square brackets for a list or text.",
        "Only maps have named fields, but this value is %s.", b_type_of(obj));
  return b_null();
}

void b_set_prop(BValue obj, const char *key, BValue value, BLoc loc) {
  if (obj.tag != T_MAP) {
    failf(loc, "type", "Use a map, or change a list item with items[0] = value.",
          "Only maps can have named fields, but this value is %s.", b_type_of(obj));
  }
  b_map_put(obj.as.map, key, value);
}

BValue b_index(BValue obj, BValue key, BLoc loc) {
  if (obj.tag == T_LIST) {
    BList *list = obj.as.list;
    if (key.tag != T_NUM || key.as.num != floor(key.as.num) || !isfinite(key.as.num)) {
      failf(loc, "type", "Use a whole number, like items[0].",
            "A list index must be a whole number, but it got %s.", b_type_of(key));
    }
    int index = (int)key.as.num;
    if (key.as.num < 0 || index != key.as.num || index >= list->len) {
      char hint[160];
      if (list->len == 0) snprintf(hint, sizeof(hint), "This list is empty. Add an item before you read item 0.");
      else snprintf(hint, sizeof(hint), "Use an index from 0 to %d.", list->len - 1);
      failf(loc, "runtime", hint, "List index %d is outside this list of %d item%s.",
            index, list->len, list->len == 1 ? "" : "s");
    }
    return list->items[index];
  }
  if (obj.tag == T_STR) {
    BStr *s = obj.as.str;
    if (key.tag != T_NUM || key.as.num != floor(key.as.num) || !isfinite(key.as.num)) {
      failf(loc, "type", "Use a whole number, like name[0].",
            "A text index must be a whole number, but it got %s.", b_type_of(key));
    }
    int count = b_utf8_len(s->data, s->len);
    int index = (int)key.as.num;
    if (key.as.num < 0 || index != key.as.num || index >= count) {
      char hint[160];
      if (count == 0) snprintf(hint, sizeof(hint), "This text is empty.");
      else snprintf(hint, sizeof(hint), "Use an index from 0 to %d.", count - 1);
      failf(loc, "runtime", hint, "Text index %d is outside this text of %d character%s.",
            index, count, count == 1 ? "" : "s");
    }
    int start = b_utf8_offset(s->data, s->len, index);
    int end = b_utf8_offset(s->data, s->len, index + 1);
    return b_str_n(s->data + start, end - start);
  }
  if (obj.tag == T_MAP) {
    if (key.tag != T_STR) {
      failf(loc, "type", "Use a text key, like user[\"name\"].",
            "A map key must be text, but it got %s.", b_type_of(key));
    }
    int idx = b_map_find(obj.as.map, key.as.str->data, key.as.str->len);
    if (idx >= 0) return obj.as.map->entries[idx].value;
    failf(loc, "runtime", "Use map.get(map, \"key\", default) if the key may be missing.",
          "The map has no key '%s'.", key.as.str->data);
  }
  failf(loc, "type", "Use items[0] for a list, name[0] for text, or user[\"name\"] for a map.",
        "You can only use [ ] on a list, text, or map, but this value is %s.", b_type_of(obj));
  return b_null();
}

void b_set_index(BValue obj, BValue key, BValue value, BLoc loc) {
  if (obj.tag == T_LIST) {
    BList *list = obj.as.list;
    if (key.tag != T_NUM || key.as.num != floor(key.as.num) || !isfinite(key.as.num)) {
      failf(loc, "type", "Use a whole number, like items[0].",
            "A list index must be a whole number, but it got %s.", b_type_of(key));
    }
    int index = (int)key.as.num;
    if (key.as.num < 0 || index != key.as.num || index >= list->len) {
      char hint[160];
      if (list->len == 0) snprintf(hint, sizeof(hint), "This list is empty. Add an item with list.push before you set item 0.");
      else snprintf(hint, sizeof(hint), "Use an index from 0 to %d.", list->len - 1);
      failf(loc, "runtime", hint, "List index %d is outside this list of %d item%s.",
            index, list->len, list->len == 1 ? "" : "s");
    }
    list->items[index] = value;
    return;
  }
  if (obj.tag == T_STR) {
    b_fail("Text cannot be changed.", "Make new text with text.replace or text.slice, or use a list of letters.", loc, "runtime");
  }
  if (obj.tag == T_MAP) {
    if (key.tag != T_STR) {
      failf(loc, "type", "Use a text key, like user[\"name\"].",
            "A map key must be text, but it got %s.", b_type_of(key));
    }
    b_map_put_n(obj.as.map, key.as.str->data, key.as.str->len, value);
    return;
  }
  failf(loc, "type", "Use items[0] = value for a list, or user[\"name\"] = value for a map.",
        "You can only set an item in a list or a map, but this value is %s.", b_type_of(obj));
}

BValue b_concat_texts(int n, BValue *parts) {
  BBuf out;
  b_buf_init(&out);
  for (int i = 0; i < n; i += 1) {
    b_buf_add(&out, parts[i].as.str->data, (size_t)parts[i].as.str->len);
  }
  return b_buf_value(&out);
}

BValue b_call_fn(BValue fn, int argc, BValue *argv, BLoc loc) {
  if (fn.tag != T_FUNC) {
    failf(loc, "type", "Check the name, or remove the ( ) after it.",
          "You can only call a function, but this value is %s.", b_type_of(fn));
  }
  return fn.as.func->fn(argc, argv, loc);
}

/* Iteration. */
BIter b_iter_new(BValue v, BLoc loc) {
  BIter it;
  memset(&it, 0, sizeof(it));
  it.kind = 0;
  it.items = NULL;
  it.index = 0;
  if (v.tag == T_LIST) {
    BValue copy = b_list_new();
    for (int i = 0; i < v.as.list->len; i += 1) b_list_add(copy.as.list, v.as.list->items[i]);
    it.items = copy.as.list;
    return it;
  }
  if (v.tag == T_STR) {
    BValue copy = b_list_new();
    BStr *s = v.as.str;
    int count = b_utf8_len(s->data, s->len);
    for (int i = 0; i < count; i += 1) {
      int start = b_utf8_offset(s->data, s->len, i);
      int end = b_utf8_offset(s->data, s->len, i + 1);
      b_list_add(copy.as.list, b_str_n(s->data + start, end - start));
    }
    it.items = copy.as.list;
    return it;
  }
  if (v.tag == T_MAP) {
    BValue copy = b_list_new();
    for (int i = 0; i < v.as.map->len; i += 1) {
      BEntry *e = &v.as.map->entries[i];
      b_list_add(copy.as.list, b_str_n(e->key, e->klen));
    }
    it.items = copy.as.list;
    return it;
  }
  failf(loc, "type", "Use 'for item in items' with a list, text, or map. For numbers, use 'for number in 1 to 10'.",
        "A for loop needs a list, text, or map, but this value is %s.", b_type_of(v));
  return it;
}

BIter b_iter_range(BValue start, BValue end, BLoc loc) {
  BIter it;
  memset(&it, 0, sizeof(it));
  if (start.tag != T_NUM || end.tag != T_NUM || start.as.num != floor(start.as.num) ||
      end.as.num != floor(end.as.num) || !isfinite(start.as.num) || !isfinite(end.as.num)) {
    b_fail("A for range needs two whole numbers.", "Use whole numbers, like 1 to 5.", loc, "type");
  }
  it.items = NULL;
  it.index = 0;
  it.cur = start.as.num;
  it.end = end.as.num;
  it.kind = start.as.num <= end.as.num ? 1 : 2;
  return it;
}

int b_iter_next(BIter *it, BValue *out) {
  if (it->kind == 1) {
    if (it->cur > it->end) return 0;
    *out = b_num(it->cur);
    it->cur += 1;
    return 1;
  }
  if (it->kind == 2) {
    if (it->cur < it->end) return 0;
    *out = b_num(it->cur);
    it->cur -= 1;
    return 1;
  }
  if (it->items == NULL || it->index >= it->items->len) return 0;
  *out = it->items->items[it->index];
  it->index += 1;
  return 1;
}

/* Global functions. */
BValue b_global_print(int argc, BValue *args, BLoc loc) {
  (void)loc;
  for (int i = 0; i < argc; i += 1) {
    if (i > 0) fputc(' ', stdout);
    if (args[i].tag == T_STR) {
      fwrite(args[i].as.str->data, 1, (size_t)args[i].as.str->len, stdout);
    } else {
      BValue text = b_repr(args[i]);
      fwrite(text.as.str->data, 1, (size_t)text.as.str->len, stdout);
    }
  }
  fputc('\n', stdout);
  return b_null();
}

BValue b_global_input(int argc, BValue *args, BLoc loc) {
  BValue prompt = argc > 0 ? args[0] : b_undef();
  if (prompt.tag != T_UNDEF) b_need_str(prompt, "input", "prompt", loc);
  if (prompt.tag == T_STR && prompt.as.str->len > 0) {
    fwrite(prompt.as.str->data, 1, (size_t)prompt.as.str->len, stdout);
    fflush(stdout);
  }
  char *line = NULL;
  size_t cap = 0;
  ssize_t n = getline(&line, &cap, stdin);
  if (n < 0) {
    free(line);
    b_fail("There is no more input to read.", "Give the program another line of input, or stop asking for input.", loc, "runtime");
  }
  while (n > 0 && (line[n - 1] == '\n' || line[n - 1] == '\r')) n -= 1;
  BValue out = b_str_n(line, (int)n);
  free(line);
  return out;
}

BValue b_global_len(int argc, BValue *args, BLoc loc) {
  BValue v = argc > 0 ? args[0] : b_undef();
  if (v.tag == T_STR) return b_num(b_utf8_len(v.as.str->data, v.as.str->len));
  if (v.tag == T_LIST) return b_num(v.as.list->len);
  if (v.tag == T_MAP) return b_num(v.as.map->len);
  failf(loc, "type", "Pass a list, text, or map to len.",
        "len needs a list, text, or map, but it got %s.", b_type_of(v));
  return b_null();
}

BValue b_global_number(int argc, BValue *args, BLoc loc) {
  BValue v = argc > 0 ? args[0] : b_undef();
  if (v.tag == T_NUM) return b_num(check_finite_num(v.as.num, loc));
  if (v.tag == T_STR) {
    const char *s = v.as.str->data;
    int n = v.as.str->len;
    int a = 0;
    int b = n;
    while (a < b && (s[a] == ' ' || s[a] == '\t' || s[a] == '\n' || s[a] == '\r' || s[a] == '\f' || s[a] == '\v')) a += 1;
    while (b > a && (s[b - 1] == ' ' || s[b - 1] == '\t' || s[b - 1] == '\n' || s[b - 1] == '\r' || s[b - 1] == '\f' || s[b - 1] == '\v')) b -= 1;
    int i = a;
    if (i < b && (s[i] == '+' || s[i] == '-')) i += 1;
    int digits = 0;
    while (i < b && isdigit((unsigned char)s[i])) { i += 1; digits += 1; }
    if (i < b && s[i] == '.') {
      i += 1;
      while (i < b && isdigit((unsigned char)s[i])) { i += 1; digits += 1; }
    }
    int ok = digits > 0 && i == b;
    if (!ok) {
      failf(loc, "type", "Use digits like \"42\" or \"-3.5\".",
            "number could not read \"%s\" as a number.", s);
    }
    char *copy = b_memdup(s + a, (size_t)(b - a));
    errno = 0;
    double parsed = strtod(copy, NULL);
    if (!isfinite(parsed)) {
      failf(loc, "type", "Use a smaller number.", "\"%s\" is too large to use as a number.", s);
    }
    return b_num(parsed);
  }
  failf(loc, "type", "Write number(\"42\") or use a number value.",
        "number needs text or a number, but it got %s.", b_type_of(v));
  return b_null();
}

BValue b_global_error(int argc, BValue *args, BLoc loc) {
  BValue v = argc > 0 ? args[0] : b_undef();
  BStr *msg = b_need_str(v, "error", "message", loc);
  BValue map = b_map_new();
  b_map_put(map.as.map, "message", b_str_n(msg->data, msg->len));
  b_map_put(map.as.map, "kind", b_str("user"));
  b_map_put(map.as.map, "file", b_null());
  b_map_put(map.as.map, "line", b_null());
  b_map_put(map.as.map, "column", b_null());
  return map;
}

BValue b_global_type_name(int argc, BValue *args, BLoc loc) {
  (void)loc;
  return b_str(b_type_of(argc > 0 ? args[0] : b_undef()));
}

BValue b_global_is_null(int argc, BValue *args, BLoc loc) {
  (void)loc;
  return b_bool(argc > 0 && args[0].tag == T_NULL);
}

BValue b_global_check(int argc, BValue *args, BLoc loc) {
  BValue cond = argc > 0 ? args[0] : b_undef();
  b_need_bool(cond, loc);
  BValue message = argc > 1 ? args[1] : b_undef();
  if (message.tag == T_UNDEF) message = b_str("The check failed.");
  b_need_str(message, "check", "message", loc);
  if (!cond.as.b) {
    b_fail(message.as.str->data, "Look at the values near this line. The check expected true.", loc, "test");
  }
  return b_null();
}

BValue b_global_check_equal(int argc, BValue *args, BLoc loc) {
  BValue actual = argc > 0 ? args[0] : b_undef();
  BValue expected = argc > 1 ? args[1] : b_undef();
  BValue message = argc > 2 ? args[2] : b_undef();
  if (message.tag == T_UNDEF) message = b_null();
  if (message.tag != T_NULL) b_need_str(message, "check_equal", "message", loc);
  if (!b_deep_equal(actual, expected)) {
    BValue expText = b_repr(expected);
    BValue actText = b_repr(actual);
    BBuf out;
    b_buf_init(&out);
    if (message.tag == T_NULL) {
      b_buf_adds(&out, "Check failed: expected ");
    } else {
      b_buf_add(&out, message.as.str->data, (size_t)message.as.str->len);
      b_buf_adds(&out, " (expected ");
    }
    b_buf_add(&out, expText.as.str->data, (size_t)expText.as.str->len);
    b_buf_adds(&out, ", but got ");
    b_buf_add(&out, actText.as.str->data, (size_t)actText.as.str->len);
    b_buf_adds(&out, message.tag == T_NULL ? "." : ".)");
    b_buf_addc(&out, '\0');
    b_fail(out.data, "Check the code or the expected value in this test, then try again.", loc, "test");
  }
  return b_null();
}

BValue b_env_global;

BValue b_caught(BLoc loc) {
  BValue map = b_map_new();
  const char *msg = b_error.active && b_error.message ? b_error.message : "Something went wrong.";
  const char *kind = b_error.active && b_error.kind ? b_error.kind : "internal";
  const char *code = b_error.active && b_error.code ? b_error.code : "E050";
  b_map_put(map.as.map, "message", b_str(msg));
  b_map_put(map.as.map, "kind", b_str(kind));
  b_map_put(map.as.map, "code", b_str(code));
  const char *file = source_name(b_error.active ? b_error.file : loc.file);
  b_map_put(map.as.map, "file", b_str(file));
  b_map_put(map.as.map, "line", b_num(b_error.active ? (double)b_error.line : (double)loc.line));
  b_map_put(map.as.map, "column", b_num(b_error.active ? (double)b_error.col : (double)loc.col));
  return map;
}

void b_throw_value(BValue v, BLoc loc) {
  if (v.tag == T_STR) {
    b_fail(v.as.str->data, "Read the message and fix the problem that caused it.", loc, "user");
  }
  if (v.tag == T_MAP) {
    int mi = b_map_find(v.as.map, "message", 7);
    if (mi >= 0 && v.as.map->entries[mi].value.tag == T_STR) {
      int ki = b_map_find(v.as.map, "kind", 4);
      const char *kind = "user";
      if (ki >= 0 && v.as.map->entries[ki].value.tag == T_STR) {
        kind = v.as.map->entries[ki].value.as.str->data;
      }
      b_fail(v.as.map->entries[mi].value.as.str->data,
             "Read the message and fix the problem that caused it.", loc, kind);
    }
  }
  char msg[128];
  snprintf(msg, sizeof(msg), "throw needs text or an error, but this value is %s.", b_type_of(v));
  b_fail(msg, "Write throw \"Something went wrong.\" or throw error(\"message\").", loc, "type");
}

void b_init(void) {
  b_env_global = b_map_new();
  b_map_put(b_env_global.as.map, "is_browser", b_bool(0));
  b_map_put(b_env_global.as.map, "is_server", b_bool(1));
}

void b_shutdown(void) {
  AChunk *c = a_head;
  while (c != NULL) {
    AChunk *next = c->next;
    free(c);
    c = next;
  }
  a_head = NULL;
  if (b_sources != NULL) {
    for (int i = 0; i < b_nsources; i += 1) {
      /* Names live in the arena, which is already freed. */
      b_sources[i].name = NULL;
    }
    free(b_sources);
    b_sources = NULL;
    b_nsources = 0;
    b_capsources = 0;
  }
  b_handlers = NULL;
}
