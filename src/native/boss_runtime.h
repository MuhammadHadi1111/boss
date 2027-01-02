#ifndef BOSS_RUNTIME_H
#define BOSS_RUNTIME_H

#include <stddef.h>
#include <setjmp.h>

typedef struct BValue BValue;
typedef struct BStr BStr;
typedef struct BList BList;
typedef struct BMap BMap;
typedef struct BFunc BFunc;

enum {
  T_NULL = 0,
  T_UNDEF = 1,
  T_NUM = 2,
  T_BOOL = 3,
  T_STR = 4,
  T_LIST = 5,
  T_MAP = 6,
  T_FUNC = 7
};

struct BValue {
  int tag;
  union {
    double num;
    int b;
    BStr *str;
    BList *list;
    BMap *map;
    BFunc *func;
  } as;
};

typedef struct BLoc {
  int file;
  int line;
  int col;
} BLoc;

typedef BValue (*BossFn)(int argc, BValue *argv, BLoc loc);

typedef struct BHandler {
  jmp_buf buf;
  struct BHandler *prev;
} BHandler;

extern BHandler *b_handlers;
#define B_TRY_PUSH(h) ((h).prev = b_handlers, b_handlers = &(h), setjmp((h).buf))

typedef struct BIter {
  int kind;
  BList *items;
  int index;
  double cur;
  double end;
} BIter;

typedef struct BBuf {
  char *data;
  size_t len;
  size_t cap;
} BBuf;

struct BStr {
  int len;
  char *data;
};

struct BList {
  int len;
  int cap;
  BValue *items;
};

typedef struct BEntry {
  char *key;
  int klen;
  BValue value;
} BEntry;

struct BMap {
  int len;
  int cap;
  BEntry *entries;
};

struct BFunc {
  BossFn fn;
  const char *name;
  int params;
  int required;
};

extern BValue b_env_global;

/* Memory and text buffers. */
void *b_alloc(size_t n);
char *b_memdup(const char *s, size_t n);
void b_buf_init(BBuf *b);
void b_buf_add(BBuf *b, const char *s, size_t n);
void b_buf_adds(BBuf *b, const char *s);
void b_buf_addc(BBuf *b, char c);
BValue b_buf_value(BBuf *b);

/* Lifecycle, sources, and errors. */
void b_add_source(int id, const char *name, int nlines, const char **lines);
void b_init(void);
void b_shutdown(void);
void b_report_error(void);
void b_fail(const char *message, const char *hint, BLoc loc, const char *kind);
void b_throw_value(BValue v, BLoc loc);
BValue b_caught(BLoc loc);
int b_try_push(BHandler *h);
void b_try_pop(void);
void b_try_pop_n(int n);

/* Values. */
BValue b_null(void);
BValue b_undef(void);
BValue b_bool(int x);
BValue b_num(double x);
BValue b_str(const char *s);
BValue b_str_n(const char *s, int len);
BValue b_list_new(void);
void b_list_add(BList *list, BValue v);
BValue b_map_new(void);
void b_map_put_n(BMap *m, const char *key, int klen, BValue v);
void b_map_put(BMap *m, const char *key, BValue v);
int b_map_find(BMap *m, const char *key, int klen);
BValue b_list_lit(int n, BValue *items);
BValue b_map_make(int n, const char **keys, BValue *vals, BLoc loc);
BValue b_func(BossFn fn, const char *name, int params, int required);

/* Text and comparison. */
void b_format_number(double n, char *buf, size_t cap);
BValue b_num_to_str(double n);
BValue b_repr(BValue v);
BValue b_to_text(BValue v, BLoc loc);
int b_deep_equal(BValue a, BValue b);
const char *b_type_of(BValue v);

/* UTF-8 helpers. */
int b_utf8_len(const char *s, int n);
int b_utf8_offset(const char *s, int n, int cp);
int b_utf8_count_prefix(const char *s, int n);

/* Checks. */
BValue b_need_bool(BValue v, BLoc loc);
BValue b_check_hint(BValue v, const char *hint, BLoc loc, const char *what, const char *fix);
void b_check_param(BValue v, const char *hint, const char *param, const char *fn, BLoc loc);
void b_check_return(BValue v, const char *hint, const char *fn, BLoc loc);
void b_need_arg(BValue v, const char *fn, const char *param, BLoc loc);
void b_fail_extra_args(const char *fn, int want, int got, BLoc loc);
BStr *b_need_str(BValue v, const char *fn, const char *param, BLoc loc);
double b_need_number(BValue v, const char *fn, const char *param, BLoc loc);
double b_need_whole(BValue v, const char *fn, const char *param, BLoc loc);
BList *b_need_list(BValue v, const char *fn, const char *param, BLoc loc);
BMap *b_need_map(BValue v, const char *fn, const char *param, BLoc loc);
int b_need_bool_val(BValue v, const char *fn, const char *param, BLoc loc);
BFunc *b_need_function(BValue v, const char *fn, const char *param, BLoc loc);

/* Operations. */
BValue b_add(BValue a, BValue b, BLoc loc);
BValue b_sub(BValue a, BValue b, BLoc loc);
BValue b_mul(BValue a, BValue b, BLoc loc);
BValue b_div(BValue a, BValue b, BLoc loc);
BValue b_mod(BValue a, BValue b, BLoc loc);
BValue b_eq(BValue a, BValue b);
BValue b_ne(BValue a, BValue b);
BValue b_lt(BValue a, BValue b, BLoc loc);
BValue b_le(BValue a, BValue b, BLoc loc);
BValue b_gt(BValue a, BValue b, BLoc loc);
BValue b_ge(BValue a, BValue b, BLoc loc);
BValue b_neg(BValue v, BLoc loc);
BValue b_not(BValue v, BLoc loc);
BValue b_prop(BValue obj, const char *key, BLoc loc);
void b_set_prop(BValue obj, const char *key, BValue value, BLoc loc);
BValue b_index(BValue obj, BValue key, BLoc loc);
void b_set_index(BValue obj, BValue key, BValue value, BLoc loc);
BValue b_concat_texts(int n, BValue *parts);
BValue b_call_fn(BValue fn, int argc, BValue *argv, BLoc loc);

/* Iteration. */
BIter b_iter_new(BValue v, BLoc loc);
BIter b_iter_range(BValue start, BValue end, BLoc loc);
int b_iter_next(BIter *it, BValue *out);

/* Global functions. */
BValue b_global_print(int argc, BValue *args, BLoc loc);
BValue b_global_input(int argc, BValue *args, BLoc loc);
BValue b_global_len(int argc, BValue *args, BLoc loc);
BValue b_global_number(int argc, BValue *args, BLoc loc);
BValue b_global_error(int argc, BValue *args, BLoc loc);
BValue b_global_type_name(int argc, BValue *args, BLoc loc);
BValue b_global_is_null(int argc, BValue *args, BLoc loc);
BValue b_global_check(int argc, BValue *args, BLoc loc);
BValue b_global_check_equal(int argc, BValue *args, BLoc loc);

/* Module: text. */
BValue b_text_of(BValue value, BLoc loc);
BValue b_text_upper(BValue text, BLoc loc);
BValue b_text_lower(BValue text, BLoc loc);
BValue b_text_trim(BValue text, BLoc loc);
BValue b_text_split(BValue text, BValue sep, BLoc loc);
BValue b_text_join(BValue parts, BValue sep, BLoc loc);
BValue b_text_replace(BValue text, BValue oldv, BValue newv, BLoc loc);
BValue b_text_slice(BValue text, BValue start, BValue end, BLoc loc);
BValue b_text_index_of(BValue text, BValue part, BLoc loc);
BValue b_text_contains(BValue text, BValue part, BLoc loc);
BValue b_text_starts_with(BValue text, BValue part, BLoc loc);
BValue b_text_ends_with(BValue text, BValue part, BLoc loc);
BValue b_text_repeat(BValue text, BValue count, BLoc loc);
BValue b_text_capitalize(BValue text, BLoc loc);
BValue b_text_pad_start(BValue text, BValue width, BValue fill, BLoc loc);
BValue b_text_pad_end(BValue text, BValue width, BValue fill, BLoc loc);
BValue b_text_lines(BValue text, BLoc loc);
BValue b_text_words(BValue text, BLoc loc);
BValue b_text_last_index_of(BValue text, BValue part, BLoc loc);
BValue b_text_reverse(BValue text, BLoc loc);
BValue b_text_count(BValue text, BValue part, BLoc loc);

/* Module: list. */
BValue b_list_push(BValue list, BValue value, BLoc loc);
BValue b_list_pop(BValue list, BLoc loc);
BValue b_list_insert(BValue list, BValue index, BValue value, BLoc loc);
BValue b_list_remove_at(BValue list, BValue index, BLoc loc);
BValue b_list_set(BValue list, BValue index, BValue value, BLoc loc);
BValue b_list_slice(BValue list, BValue start, BValue end, BLoc loc);
BValue b_list_concat(BValue first, BValue second, BLoc loc);
BValue b_list_index_of(BValue list, BValue value, BLoc loc);
BValue b_list_contains(BValue list, BValue value, BLoc loc);
BValue b_list_sorted(BValue list, BLoc loc);
BValue b_list_reversed(BValue list, BLoc loc);
BValue b_list_map(BValue list, BValue fn, BLoc loc);
BValue b_list_filter(BValue list, BValue fn, BLoc loc);
BValue b_list_reduce(BValue list, BValue initial, BValue fn, BLoc loc);
BValue b_list_first(BValue list, BLoc loc);
BValue b_list_last(BValue list, BLoc loc);
BValue b_list_sum(BValue list, BLoc loc);
BValue b_list_unique(BValue list, BLoc loc);
BValue b_list_clear(BValue list, BLoc loc);
BValue b_list_flatten(BValue list, BLoc loc);

/* Module: map. */
BValue b_map_keys(BValue map, BLoc loc);
BValue b_map_values(BValue map, BLoc loc);
BValue b_map_entries(BValue map, BLoc loc);
BValue b_map_get(BValue map, BValue key, BValue fallback, BLoc loc);
BValue b_map_has(BValue map, BValue key, BLoc loc);
BValue b_map_set(BValue map, BValue key, BValue value, BLoc loc);
BValue b_map_remove(BValue map, BValue key, BLoc loc);
BValue b_map_merged(BValue first, BValue second, BLoc loc);
BValue b_map_copy(BValue map, BLoc loc);
BValue b_map_clear(BValue map, BLoc loc);
BValue b_map_from_entries(BValue entries, BLoc loc);

/* Module: math. */
BValue b_math_abs(BValue value, BLoc loc);
BValue b_math_floor(BValue value, BLoc loc);
BValue b_math_ceil(BValue value, BLoc loc);
BValue b_math_round(BValue value, BLoc loc);
BValue b_math_min(BValue first, BValue second, BLoc loc);
BValue b_math_max(BValue first, BValue second, BLoc loc);
BValue b_math_sqrt(BValue value, BLoc loc);
BValue b_math_power(BValue base, BValue exponent, BLoc loc);
BValue b_math_sin(BValue value, BLoc loc);
BValue b_math_cos(BValue value, BLoc loc);
BValue b_math_tan(BValue value, BLoc loc);

/* Module: random. */
BValue b_random_seed(BValue value, BLoc loc);
BValue b_random_number(BLoc loc);
BValue b_random_integer(BValue minimum, BValue maximum, BLoc loc);
BValue b_random_pick(BValue list, BLoc loc);
BValue b_random_shuffle(BValue list, BLoc loc);

/* Module: time. */
BValue b_time_now_ms(BLoc loc);
BValue b_time_sleep(BValue milliseconds, BLoc loc);
BValue b_time_iso(BValue milliseconds, BLoc loc);

/* Module: date. */
BValue b_date_now(BLoc loc);
BValue b_date_make(BValue year, BValue month, BValue day, BValue hour, BValue minute, BValue second, BLoc loc);
BValue b_date_parse(BValue text, BLoc loc);
BValue b_date_format(BValue when, BValue pattern, BLoc loc);
BValue b_date_add_days(BValue when, BValue days, BLoc loc);
BValue b_date_days_between(BValue first, BValue second, BLoc loc);
BValue b_date_compare(BValue first, BValue second, BLoc loc);

/* Module: regex. */
BValue b_regex_test(BValue text, BValue pattern, BValue flags, BLoc loc);
BValue b_regex_find(BValue text, BValue pattern, BValue flags, BLoc loc);
BValue b_regex_find_all(BValue text, BValue pattern, BValue flags, BLoc loc);
BValue b_regex_groups(BValue text, BValue pattern, BValue flags, BLoc loc);
BValue b_regex_replace(BValue text, BValue pattern, BValue replacement, BValue flags, BLoc loc);
BValue b_regex_split(BValue text, BValue pattern, BValue flags, BLoc loc);
BValue b_regex_escape(BValue text, BLoc loc);

/* Module: json. */
BValue b_json_parse(BValue text, BLoc loc);
BValue b_json_stringify(BValue value, BValue pretty, BLoc loc);

/* Module: files. */
BValue b_files_read_text(BValue path, BLoc loc);
BValue b_files_write_text(BValue path, BValue text, BLoc loc);
BValue b_files_append_text(BValue path, BValue text, BLoc loc);
BValue b_files_exists(BValue path, BLoc loc);
BValue b_files_list(BValue path, BLoc loc);
BValue b_files_remove(BValue path, BLoc loc);
BValue b_files_make_folder(BValue path, BLoc loc);

#endif
