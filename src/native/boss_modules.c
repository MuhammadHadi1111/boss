#define _POSIX_C_SOURCE 200809L
#define _DEFAULT_SOURCE
#include "boss_runtime.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <stdint.h>
#include <ctype.h>
#include <errno.h>
#include <time.h>
#include <regex.h>
#include <dirent.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <unistd.h>

static int has_byte(const char *s, int len, const char *part, int plen) {
  if (plen == 0) return 1;
  if (plen > len) return 0;
  for (int i = 0; i + plen <= len; i += 1) {
    if (memcmp(s + i, part, (size_t)plen) == 0) return 1;
  }
  return 0;
}

static int find_byte(const char *s, int len, const char *part, int plen, int from) {
  if (plen == 0) return from <= len ? from : len;
  if (plen > len) return -1;
  for (int i = from; i + plen <= len; i += 1) {
    if (memcmp(s + i, part, (size_t)plen) == 0) return i;
  }
  return -1;
}

static int is_space_byte(char c) {
  return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f' || c == '\v';
}

/* Text ------------------------------------------------------------------- */

BValue b_text_of(BValue value, BLoc loc) {
  return b_to_text(value, loc);
}

static BValue text_map_case(BValue text, BLoc loc, int upper) {
  BStr *s = b_need_str(text, upper ? "text.upper" : "text.lower", "text", loc);
  char *out = (char *)b_alloc((size_t)s->len + 1);
  for (int i = 0; i < s->len; i += 1) {
    unsigned char c = (unsigned char)s->data[i];
    if (c < 128) {
      out[i] = (char)(upper ? toupper(c) : tolower(c));
    } else {
      out[i] = (char)c;
    }
  }
  return b_str_n(out, s->len);
}

BValue b_text_upper(BValue text, BLoc loc) {
  return text_map_case(text, loc, 1);
}

BValue b_text_lower(BValue text, BLoc loc) {
  return text_map_case(text, loc, 0);
}

BValue b_text_trim(BValue text, BLoc loc) {
  BStr *s = b_need_str(text, "text.trim", "text", loc);
  int a = 0;
  int b = s->len;
  while (a < b && is_space_byte(s->data[a])) a += 1;
  while (b > a && is_space_byte(s->data[b - 1])) b -= 1;
  return b_str_n(s->data + a, b - a);
}

BValue b_text_split(BValue text, BValue sep, BLoc loc) {
  BStr *t = b_need_str(text, "text.split", "text", loc);
  BStr *sp = b_need_str(sep, "text.split", "separator", loc);
  if (sp->len == 0) {
    b_fail("text.split needs a separator that is not empty.",
           "Use a separator like \",\" or \" \", or use len(text) and index to walk the letters.",
           loc, "runtime");
  }
  BValue out = b_list_new();
  int start = 0;
  int i = 0;
  while (i + sp->len <= t->len) {
    if (memcmp(t->data + i, sp->data, (size_t)sp->len) == 0) {
      b_list_add(out.as.list, b_str_n(t->data + start, i - start));
      i += sp->len;
      start = i;
    } else {
      i += 1;
    }
  }
  b_list_add(out.as.list, b_str_n(t->data + start, t->len - start));
  return out;
}

BValue b_text_join(BValue parts, BValue sep, BLoc loc) {
  BList *list = b_need_list(parts, "text.join", "parts", loc);
  BValue sepVal = sep;
  if (sepVal.tag == T_UNDEF) sepVal = b_str("");
  BStr *sp = b_need_str(sepVal, "text.join", "separator", loc);
  BBuf out;
  b_buf_init(&out);
  for (int i = 0; i < list->len; i += 1) {
    if (i > 0) b_buf_add(&out, sp->data, (size_t)sp->len);
    BValue piece = b_to_text(list->items[i], loc);
    b_buf_add(&out, piece.as.str->data, (size_t)piece.as.str->len);
  }
  return b_buf_value(&out);
}

BValue b_text_replace(BValue text, BValue oldv, BValue newv, BLoc loc) {
  BStr *t = b_need_str(text, "text.replace", "text", loc);
  BStr *old = b_need_str(oldv, "text.replace", "old", loc);
  BStr *nw = b_need_str(newv, "text.replace", "new", loc);
  if (old->len == 0) {
    b_fail("text.replace needs an 'old' text that is not empty.",
           "Write the text you want to replace, like text.replace(name, \"a\", \"b\").",
           loc, "runtime");
  }
  BBuf out;
  b_buf_init(&out);
  int start = 0;
  int i = 0;
  while (i + old->len <= t->len) {
    if (memcmp(t->data + i, old->data, (size_t)old->len) == 0) {
      b_buf_add(&out, t->data + start, (size_t)(i - start));
      b_buf_add(&out, nw->data, (size_t)nw->len);
      i += old->len;
      start = i;
    } else {
      i += 1;
    }
  }
  b_buf_add(&out, t->data + start, (size_t)(t->len - start));
  return b_buf_value(&out);
}

BValue b_text_slice(BValue text, BValue start, BValue end, BLoc loc) {
  BStr *t = b_need_str(text, "text.slice", "text", loc);
  int count = b_utf8_len(t->data, t->len);
  double ds = b_need_whole(start, "text.slice", "start", loc);
  double de = count;
  if (end.tag != T_UNDEF) de = b_need_whole(end, "text.slice", "end", loc);
  if (ds < 0 || ds > count) {
    char hint[80];
    snprintf(hint, sizeof(hint), "Use a number from 0 to %d.", count);
    b_fail("text.slice start index is outside the text.", hint, loc, "runtime");
  }
  if (de < 0 || de > count) {
    char hint[80];
    snprintf(hint, sizeof(hint), "Use a number from 0 to %d.", count);
    b_fail("text.slice end index is outside the text.", hint, loc, "runtime");
  }
  if (ds > de) {
    b_fail("text.slice needs a start that is not after the end.", "Use a start from 0 to the end value.", loc, "runtime");
  }
  int a = b_utf8_offset(t->data, t->len, (int)ds);
  int b = b_utf8_offset(t->data, t->len, (int)de);
  return b_str_n(t->data + a, b - a);
}

BValue b_text_index_of(BValue text, BValue part, BLoc loc) {
  BStr *t = b_need_str(text, "text.index_of", "text", loc);
  BStr *p = b_need_str(part, "text.index_of", "part", loc);
  if (p->len == 0) return b_num(0);
  int idx = find_byte(t->data, t->len, p->data, p->len, 0);
  if (idx < 0) return b_num(-1);
  return b_num(b_utf8_count_prefix(t->data, idx));
}

BValue b_text_contains(BValue text, BValue part, BLoc loc) {
  BStr *t = b_need_str(text, "text.contains", "text", loc);
  BStr *p = b_need_str(part, "text.contains", "part", loc);
  return b_bool(has_byte(t->data, t->len, p->data, p->len));
}

BValue b_text_starts_with(BValue text, BValue part, BLoc loc) {
  BStr *t = b_need_str(text, "text.starts_with", "text", loc);
  BStr *p = b_need_str(part, "text.starts_with", "part", loc);
  if (p->len > t->len) return b_bool(0);
  return b_bool(memcmp(t->data, p->data, (size_t)p->len) == 0);
}

BValue b_text_ends_with(BValue text, BValue part, BLoc loc) {
  BStr *t = b_need_str(text, "text.ends_with", "text", loc);
  BStr *p = b_need_str(part, "text.ends_with", "part", loc);
  if (p->len > t->len) return b_bool(0);
  return b_bool(memcmp(t->data + t->len - p->len, p->data, (size_t)p->len) == 0);
}

BValue b_text_repeat(BValue text, BValue count, BLoc loc) {
  BStr *t = b_need_str(text, "text.repeat", "text", loc);
  double dc = b_need_whole(count, "text.repeat", "count", loc);
  if (dc < 0) {
    b_fail("text.repeat needs a count of 0 or more.", "Use a count like 3.", loc, "runtime");
  }
  if ((double)t->len * dc > 1000000.0) {
    b_fail("This text would be too long.", "Use a smaller count.", loc, "runtime");
  }
  BBuf out;
  b_buf_init(&out);
  for (int i = 0; i < (int)dc; i += 1) b_buf_add(&out, t->data, (size_t)t->len);
  return b_buf_value(&out);
}

BValue b_text_capitalize(BValue text, BLoc loc) {
  BStr *t = b_need_str(text, "text.capitalize", "text", loc);
  if (t->len == 0) return b_str("");
  char *out = (char *)b_alloc((size_t)t->len + 1);
  memcpy(out, t->data, (size_t)t->len);
  unsigned char c = (unsigned char)out[0];
  if (c < 128) out[0] = (char)toupper(c);
  return b_str_n(out, t->len);
}

static BValue text_pad(BValue text, BValue width, BValue fill, BLoc loc, int start) {
  const char *fn = start ? "text.pad_start" : "text.pad_end";
  BStr *t = b_need_str(text, fn, "text", loc);
  double dw = b_need_whole(width, fn, "width", loc);
  if (dw < 0 || dw > 100000) {
    char hint[80];
    snprintf(hint, sizeof(hint), "%s needs a width from 0 to 100000.", fn);
    b_fail(hint, "Use a small width, like 8.", loc, "runtime");
  }
  BValue fillVal = fill;
  if (fillVal.tag == T_UNDEF) fillVal = b_str(" ");
  BStr *f = b_need_str(fillVal, fn, "fill", loc);
  if (f->len == 0) {
    char msg[96];
    snprintf(msg, sizeof(msg), "%s needs a fill that is not empty.", fn);
    b_fail(msg, "Use a fill like \"0\" or \" \", or leave it out.", loc, "runtime");
  }
  int have = b_utf8_len(t->data, t->len);
  int want = (int)dw;
  if (have >= want) return b_str_n(t->data, t->len);
  int need = want - have;
  int fillCount = b_utf8_len(f->data, f->len);
  BBuf pad;
  b_buf_init(&pad);
  int added = 0;
  while (added < need) {
    int pick = need - added;
    if (pick >= fillCount) {
      b_buf_add(&pad, f->data, (size_t)f->len);
      added += fillCount;
    } else {
      int cut = b_utf8_offset(f->data, f->len, pick);
      b_buf_add(&pad, f->data, (size_t)cut);
      added += pick;
    }
  }
  BBuf out;
  b_buf_init(&out);
  if (start) {
    b_buf_add(&out, pad.data, pad.len);
    b_buf_add(&out, t->data, (size_t)t->len);
  } else {
    b_buf_add(&out, t->data, (size_t)t->len);
    b_buf_add(&out, pad.data, pad.len);
  }
  return b_buf_value(&out);
}

BValue b_text_pad_start(BValue text, BValue width, BValue fill, BLoc loc) {
  return text_pad(text, width, fill, loc, 1);
}

BValue b_text_pad_end(BValue text, BValue width, BValue fill, BLoc loc) {
  return text_pad(text, width, fill, loc, 0);
}

BValue b_text_lines(BValue text, BLoc loc) {
  BStr *t = b_need_str(text, "text.lines", "text", loc);
  BValue out = b_list_new();
  int start = 0;
  for (int i = 0; i <= t->len; i += 1) {
    if (i == t->len || t->data[i] == '\n') {
      int end = i;
      if (end > start && t->data[end - 1] == '\r') end -= 1;
      b_list_add(out.as.list, b_str_n(t->data + start, end - start));
      start = i + 1;
    }
  }
  return out;
}

BValue b_text_words(BValue text, BLoc loc) {
  BStr *t = b_need_str(text, "text.words", "text", loc);
  BValue out = b_list_new();
  int i = 0;
  while (i < t->len) {
    while (i < t->len && is_space_byte(t->data[i])) i += 1;
    if (i >= t->len) break;
    int start = i;
    while (i < t->len && !is_space_byte(t->data[i])) i += 1;
    b_list_add(out.as.list, b_str_n(t->data + start, i - start));
  }
  return out;
}

BValue b_text_last_index_of(BValue text, BValue part, BLoc loc) {
  BStr *t = b_need_str(text, "text.last_index_of", "text", loc);
  BStr *p = b_need_str(part, "text.last_index_of", "part", loc);
  if (p->len == 0) return b_num(b_utf8_len(t->data, t->len));
  int found = -1;
  for (int i = 0; i + p->len <= t->len; i += 1) {
    if (memcmp(t->data + i, p->data, (size_t)p->len) == 0) found = i;
  }
  if (found < 0) return b_num(-1);
  return b_num(b_utf8_count_prefix(t->data, found));
}

BValue b_text_reverse(BValue text, BLoc loc) {
  BStr *t = b_need_str(text, "text.reverse", "text", loc);
  int count = b_utf8_len(t->data, t->len);
  BBuf out;
  b_buf_init(&out);
  for (int i = count - 1; i >= 0; i -= 1) {
    int a = b_utf8_offset(t->data, t->len, i);
    int b = b_utf8_offset(t->data, t->len, i + 1);
    b_buf_add(&out, t->data + a, (size_t)(b - a));
  }
  return b_buf_value(&out);
}

BValue b_text_count(BValue text, BValue part, BLoc loc) {
  BStr *t = b_need_str(text, "text.count", "text", loc);
  BStr *p = b_need_str(part, "text.count", "part", loc);
  if (p->len == 0) {
    b_fail("text.count needs a part that is not empty.",
           "Write the text you want to count, like text.count(name, \"a\").", loc, "runtime");
  }
  int count = 0;
  int i = 0;
  while (i + p->len <= t->len) {
    if (memcmp(t->data + i, p->data, (size_t)p->len) == 0) {
      count += 1;
      i += p->len;
    } else {
      i += 1;
    }
  }
  return b_num(count);
}

/* List ------------------------------------------------------------------- */

static void list_bounds_fail(const char *fn, int index, int len, BLoc loc) {
  char hint[96];
  if (len == 0) snprintf(hint, sizeof(hint), "%s needs a list with items.", fn);
  else snprintf(hint, sizeof(hint), "Use an index from 0 to %d.", len - 1);
  b_fail("A list index is outside the list.", hint, loc, "runtime");
  (void)index;
}

BValue b_list_push(BValue list, BValue value, BLoc loc) {
  BList *l = b_need_list(list, "list.push", "list", loc);
  b_list_add(l, value);
  return list;
}

BValue b_list_pop(BValue list, BLoc loc) {
  BList *l = b_need_list(list, "list.pop", "list", loc);
  if (l->len == 0) {
    b_fail("list.pop cannot use an empty list.", "Check that the list has an item before you pop.", loc, "runtime");
  }
  l->len -= 1;
  return l->items[l->len];
}

BValue b_list_insert(BValue list, BValue index, BValue value, BLoc loc) {
  BList *l = b_need_list(list, "list.insert", "list", loc);
  double di = b_need_whole(index, "list.insert", "index", loc);
  if (di < 0 || di > l->len) list_bounds_fail("list.insert", (int)di, l->len, loc);
  int idx = (int)di;
  b_list_add(l, b_null());
  for (int i = l->len - 1; i > idx; i -= 1) l->items[i] = l->items[i - 1];
  l->items[idx] = value;
  return list;
}

BValue b_list_remove_at(BValue list, BValue index, BLoc loc) {
  BList *l = b_need_list(list, "list.remove_at", "list", loc);
  double di = b_need_whole(index, "list.remove_at", "index", loc);
  if (di < 0 || di >= l->len) list_bounds_fail("list.remove_at", (int)di, l->len, loc);
  int idx = (int)di;
  BValue removed = l->items[idx];
  for (int i = idx; i < l->len - 1; i += 1) l->items[i] = l->items[i + 1];
  l->len -= 1;
  return removed;
}

BValue b_list_set(BValue list, BValue index, BValue value, BLoc loc) {
  BList *l = b_need_list(list, "list.set", "list", loc);
  double di = b_need_whole(index, "list.set", "index", loc);
  if (di < 0 || di >= l->len) list_bounds_fail("list.set", (int)di, l->len, loc);
  l->items[(int)di] = value;
  return list;
}

BValue b_list_slice(BValue list, BValue start, BValue end, BLoc loc) {
  BList *l = b_need_list(list, "list.slice", "list", loc);
  double ds = b_need_whole(start, "list.slice", "start", loc);
  double de = l->len;
  if (end.tag != T_UNDEF) de = b_need_whole(end, "list.slice", "end", loc);
  if (ds < 0 || ds > l->len) list_bounds_fail("list.slice", (int)ds, l->len, loc);
  if (de < 0 || de > l->len) list_bounds_fail("list.slice", (int)de, l->len, loc);
  if (ds > de) {
    b_fail("list.slice needs a start that is not after the end.", "Use a start from 0 to the end value.", loc, "runtime");
  }
  BValue out = b_list_new();
  for (int i = (int)ds; i < (int)de; i += 1) b_list_add(out.as.list, l->items[i]);
  return out;
}

BValue b_list_concat(BValue first, BValue second, BLoc loc) {
  BList *a = b_need_list(first, "list.concat", "first", loc);
  BList *b = b_need_list(second, "list.concat", "second", loc);
  BValue out = b_list_new();
  for (int i = 0; i < a->len; i += 1) b_list_add(out.as.list, a->items[i]);
  for (int i = 0; i < b->len; i += 1) b_list_add(out.as.list, b->items[i]);
  return out;
}

BValue b_list_index_of(BValue list, BValue value, BLoc loc) {
  BList *l = b_need_list(list, "list.index_of", "list", loc);
  for (int i = 0; i < l->len; i += 1) {
    if (b_deep_equal(l->items[i], value)) return b_num(i);
  }
  return b_num(-1);
}

BValue b_list_contains(BValue list, BValue value, BLoc loc) {
  BList *l = b_need_list(list, "list.contains", "list", loc);
  for (int i = 0; i < l->len; i += 1) {
    if (b_deep_equal(l->items[i], value)) return b_bool(1);
  }
  return b_bool(0);
}

static int sort_mode = 0;

static int sort_compare(const void *pa, const void *pb) {
  const BValue *a = (const BValue *)pa;
  const BValue *b = (const BValue *)pb;
  if (sort_mode == 0) {
    if (a->as.num < b->as.num) return -1;
    if (a->as.num > b->as.num) return 1;
    return 0;
  }
  int c = strcmp(a->as.str->data, b->as.str->data);
  return c < 0 ? -1 : (c > 0 ? 1 : 0);
}

BValue b_list_sorted(BValue list, BLoc loc) {
  BList *l = b_need_list(list, "list.sorted", "list", loc);
  BValue out = b_list_new();
  for (int i = 0; i < l->len; i += 1) b_list_add(out.as.list, l->items[i]);
  if (out.as.list->len < 2) return out;
  int all_num = 1;
  int all_str = 1;
  for (int i = 0; i < out.as.list->len; i += 1) {
    if (out.as.list->items[i].tag != T_NUM) all_num = 0;
    if (out.as.list->items[i].tag != T_STR) all_str = 0;
  }
  if (!all_num && !all_str) {
    b_fail("list.sorted needs a list of only numbers or only texts.",
           "Use a list where all items have the same type, or write a loop to sort it.",
           loc, "type");
  }
  sort_mode = all_num ? 0 : 1;
  qsort(out.as.list->items, (size_t)out.as.list->len, sizeof(BValue), sort_compare);
  return out;
}

BValue b_list_reversed(BValue list, BLoc loc) {
  BList *l = b_need_list(list, "list.reversed", "list", loc);
  BValue out = b_list_new();
  for (int i = l->len - 1; i >= 0; i -= 1) b_list_add(out.as.list, l->items[i]);
  return out;
}

BValue b_list_map(BValue list, BValue fn, BLoc loc) {
  BList *l = b_need_list(list, "list.map", "list", loc);
  b_need_function(fn, "list.map", "function", loc);
  BValue out = b_list_new();
  for (int i = 0; i < l->len; i += 1) {
    BValue arg = l->items[i];
    b_list_add(out.as.list, b_call_fn(fn, 1, &arg, loc));
  }
  return out;
}

BValue b_list_filter(BValue list, BValue fn, BLoc loc) {
  BList *l = b_need_list(list, "list.filter", "list", loc);
  b_need_function(fn, "list.filter", "function", loc);
  BValue out = b_list_new();
  for (int i = 0; i < l->len; i += 1) {
    BValue arg = l->items[i];
    BValue keep = b_call_fn(fn, 1, &arg, loc);
    if (keep.tag != T_BOOL) {
      char msg[192];
      snprintf(msg, sizeof(msg), "The filter function must return true or false, but it returned %s.", b_type_of(keep));
      b_fail(msg, "End the filter function with a true or false value, like item > 3.", loc, "type");
    }
    if (keep.as.b) b_list_add(out.as.list, l->items[i]);
  }
  return out;
}

BValue b_list_reduce(BValue list, BValue initial, BValue fn, BLoc loc) {
  BList *l = b_need_list(list, "list.reduce", "list", loc);
  b_need_function(fn, "list.reduce", "function", loc);
  BValue carry = initial;
  for (int i = 0; i < l->len; i += 1) {
    BValue args[2];
    args[0] = carry;
    args[1] = l->items[i];
    carry = b_call_fn(fn, 2, args, loc);
  }
  return carry;
}

BValue b_list_first(BValue list, BLoc loc) {
  BList *l = b_need_list(list, "list.first", "list", loc);
  return l->len == 0 ? b_null() : l->items[0];
}

BValue b_list_last(BValue list, BLoc loc) {
  BList *l = b_need_list(list, "list.last", "list", loc);
  return l->len == 0 ? b_null() : l->items[l->len - 1];
}

BValue b_list_sum(BValue list, BLoc loc) {
  BList *l = b_need_list(list, "list.sum", "list", loc);
  double total = 0;
  for (int i = 0; i < l->len; i += 1) {
    if (l->items[i].tag != T_NUM || !isfinite(l->items[i].as.num)) {
      char hint[96];
      snprintf(hint, sizeof(hint), "Use a list with numbers only, or convert the items with number().");
      char msg[160];
      snprintf(msg, sizeof(msg), "list.sum needs a list of numbers, but item %d is %s.", i, b_type_of(l->items[i]));
      b_fail(msg, hint, loc, "type");
    }
    total += l->items[i].as.num;
  }
  if (!isfinite(total)) b_fail("This number is too large to use.", "Use smaller numbers.", loc, "runtime");
  return b_num(total);
}

BValue b_list_unique(BValue list, BLoc loc) {
  BList *l = b_need_list(list, "list.unique", "list", loc);
  BValue out = b_list_new();
  for (int i = 0; i < l->len; i += 1) {
    int found = 0;
    for (int j = 0; j < out.as.list->len; j += 1) {
      if (b_deep_equal(out.as.list->items[j], l->items[i])) {
        found = 1;
        break;
      }
    }
    if (!found) b_list_add(out.as.list, l->items[i]);
  }
  return out;
}

BValue b_list_clear(BValue list, BLoc loc) {
  BList *l = b_need_list(list, "list.clear", "list", loc);
  l->len = 0;
  return list;
}

BValue b_list_flatten(BValue list, BLoc loc) {
  BList *l = b_need_list(list, "list.flatten", "list", loc);
  BValue out = b_list_new();
  for (int i = 0; i < l->len; i += 1) {
    if (l->items[i].tag != T_LIST) {
      char msg[160];
      snprintf(msg, sizeof(msg), "list.flatten needs each item to be a list, but item %d is %s.", i, b_type_of(l->items[i]));
      b_fail(msg, "Use a list of lists, like [[1, 2], [3]].", loc, "type");
    }
    BList *inner = l->items[i].as.list;
    for (int j = 0; j < inner->len; j += 1) b_list_add(out.as.list, inner->items[j]);
  }
  return out;
}

/* Map -------------------------------------------------------------------- */

BValue b_map_keys(BValue map, BLoc loc) {
  BMap *m = b_need_map(map, "map.keys", "map", loc);
  BValue out = b_list_new();
  for (int i = 0; i < m->len; i += 1) {
    b_list_add(out.as.list, b_str_n(m->entries[i].key, m->entries[i].klen));
  }
  return out;
}

BValue b_map_values(BValue map, BLoc loc) {
  BMap *m = b_need_map(map, "map.values", "map", loc);
  BValue out = b_list_new();
  for (int i = 0; i < m->len; i += 1) b_list_add(out.as.list, m->entries[i].value);
  return out;
}

BValue b_map_entries(BValue map, BLoc loc) {
  BMap *m = b_need_map(map, "map.entries", "map", loc);
  BValue out = b_list_new();
  for (int i = 0; i < m->len; i += 1) {
    BValue entry = b_map_new();
    b_map_put(entry.as.map, "key", b_str_n(m->entries[i].key, m->entries[i].klen));
    b_map_put(entry.as.map, "value", m->entries[i].value);
    b_list_add(out.as.list, entry);
  }
  return out;
}

BValue b_map_get(BValue map, BValue key, BValue fallback, BLoc loc) {
  BMap *m = b_need_map(map, "map.get", "map", loc);
  BStr *k = b_need_str(key, "map.get", "key", loc);
  if (fallback.tag == T_UNDEF) fallback = b_null();
  int idx = b_map_find(m, k->data, k->len);
  return idx >= 0 ? m->entries[idx].value : fallback;
}

BValue b_map_has(BValue map, BValue key, BLoc loc) {
  BMap *m = b_need_map(map, "map.has", "map", loc);
  BStr *k = b_need_str(key, "map.has", "key", loc);
  return b_bool(b_map_find(m, k->data, k->len) >= 0);
}

BValue b_map_set(BValue map, BValue key, BValue value, BLoc loc) {
  BMap *m = b_need_map(map, "map.set", "map", loc);
  BStr *k = b_need_str(key, "map.set", "key", loc);
  b_map_put_n(m, k->data, k->len, value);
  return map;
}

BValue b_map_remove(BValue map, BValue key, BLoc loc) {
  BMap *m = b_need_map(map, "map.remove", "map", loc);
  BStr *k = b_need_str(key, "map.remove", "key", loc);
  int idx = b_map_find(m, k->data, k->len);
  if (idx >= 0) {
    for (int i = idx; i < m->len - 1; i += 1) m->entries[i] = m->entries[i + 1];
    m->len -= 1;
  }
  return map;
}

BValue b_map_merged(BValue first, BValue second, BLoc loc) {
  BMap *a = b_need_map(first, "map.merged", "first", loc);
  BMap *b = b_need_map(second, "map.merged", "second", loc);
  BValue out = b_map_new();
  for (int i = 0; i < a->len; i += 1) b_map_put_n(out.as.map, a->entries[i].key, a->entries[i].klen, a->entries[i].value);
  for (int i = 0; i < b->len; i += 1) b_map_put_n(out.as.map, b->entries[i].key, b->entries[i].klen, b->entries[i].value);
  return out;
}

BValue b_map_copy(BValue map, BLoc loc) {
  BMap *m = b_need_map(map, "map.copy", "map", loc);
  BValue out = b_map_new();
  for (int i = 0; i < m->len; i += 1) b_map_put_n(out.as.map, m->entries[i].key, m->entries[i].klen, m->entries[i].value);
  return out;
}

BValue b_map_clear(BValue map, BLoc loc) {
  BMap *m = b_need_map(map, "map.clear", "map", loc);
  m->len = 0;
  return map;
}

BValue b_map_from_entries(BValue entries, BLoc loc) {
  BList *list = b_need_list(entries, "map.from_entries", "entries", loc);
  BValue out = b_map_new();
  for (int i = 0; i < list->len; i += 1) {
    BValue entry = list->items[i];
    if (entry.tag != T_MAP) {
      char msg[160];
      snprintf(msg, sizeof(msg), "map.from_entries needs each item to be a map with a text key, but item %d is not one.", i);
      b_fail(msg, "Use maps like {key: \"name\", value: \"Mina\"}, as map.entries returns.", loc, "type");
    }
    int keyIdx = b_map_find(entry.as.map, "key", 3);
    if (keyIdx < 0 || entry.as.map->entries[keyIdx].value.tag != T_STR) {
      char msg[160];
      snprintf(msg, sizeof(msg), "map.from_entries needs each item to be a map with a text key, but item %d is not one.", i);
      b_fail(msg, "Use maps like {key: \"name\", value: \"Mina\"}, as map.entries returns.", loc, "type");
    }
    BStr *k = entry.as.map->entries[keyIdx].value.as.str;
    if (b_map_find(out.as.map, k->data, k->len) >= 0) {
      char msg[160];
      snprintf(msg, sizeof(msg), "map.from_entries found the key '%s' two times.", k->data);
      b_fail(msg, "Use each key one time in the entries list.", loc, "runtime");
    }
    int valIdx = b_map_find(entry.as.map, "value", 5);
    BValue value = valIdx >= 0 ? entry.as.map->entries[valIdx].value : b_null();
    if (value.tag == T_UNDEF) value = b_null();
    b_map_put_n(out.as.map, k->data, k->len, value);
  }
  return out;
}

/* Math ------------------------------------------------------------------- */

static double math_number(BValue v, const char *name, BLoc loc) {
  char fn[64];
  snprintf(fn, sizeof(fn), "math.%s", name);
  return b_need_number(v, fn, "value", loc);
}

static BValue math_result(double value, const char *name, BLoc loc) {
  if (!isfinite(value)) {
    char msg[128];
    snprintf(msg, sizeof(msg), "math.%s does not give a real number for these values.", name);
    b_fail(msg, "Check that the input is in the right range.", loc, "math");
  }
  return b_num(value);
}

BValue b_math_abs(BValue value, BLoc loc) {
  return b_num(fabs(math_number(value, "abs", loc)));
}

BValue b_math_floor(BValue value, BLoc loc) {
  return b_num(floor(math_number(value, "floor", loc)));
}

BValue b_math_ceil(BValue value, BLoc loc) {
  return b_num(ceil(math_number(value, "ceil", loc)));
}

BValue b_math_round(BValue value, BLoc loc) {
  double n = math_number(value, "round", loc);
  return b_num(floor(n + 0.5));
}

BValue b_math_min(BValue first, BValue second, BLoc loc) {
  double a = b_need_number(first, "math.min", "first", loc);
  double b = b_need_number(second, "math.min", "second", loc);
  return b_num(a < b ? a : b);
}

BValue b_math_max(BValue first, BValue second, BLoc loc) {
  double a = b_need_number(first, "math.max", "first", loc);
  double b = b_need_number(second, "math.max", "second", loc);
  return b_num(a > b ? a : b);
}

BValue b_math_sqrt(BValue value, BLoc loc) {
  double n = math_number(value, "sqrt", loc);
  if (n < 0) {
    b_fail("math.sqrt needs a number 0 or larger.", "Use a number that is not negative.", loc, "math");
  }
  return math_result(sqrt(n), "sqrt", loc);
}

BValue b_math_power(BValue base, BValue exponent, BLoc loc) {
  double a = b_need_number(base, "math.power", "base", loc);
  double b = b_need_number(exponent, "math.power", "exponent", loc);
  return math_result(pow(a, b), "power", loc);
}

BValue b_math_sin(BValue value, BLoc loc) {
  return math_result(sin(math_number(value, "sin", loc)), "sin", loc);
}

BValue b_math_cos(BValue value, BLoc loc) {
  return math_result(cos(math_number(value, "cos", loc)), "cos", loc);
}

BValue b_math_tan(BValue value, BLoc loc) {
  return math_result(tan(math_number(value, "tan", loc)), "tan", loc);
}

/* Random ----------------------------------------------------------------- */

static uint32_t random_state = 0;
static int random_seeded = 0;

static double next_random(void) {
  if (!random_seeded) {
    return ((double)rand() + 0.5) / ((double)RAND_MAX + 1.0);
  }
  random_state = random_state + 0x6d2b79f5u;
  uint32_t t = random_state;
  t = (uint32_t)((t ^ (t >> 15)) * (t | 1u));
  t ^= t + (uint32_t)((t ^ (t >> 7)) * (t | 61u));
  return (double)(t ^ (t >> 14)) / 4294967296.0;
}

BValue b_random_seed(BValue value, BLoc loc) {
  double v = b_need_whole(value, "random.seed", "value", loc);
  random_state = (uint32_t)(int64_t)v;
  random_seeded = 1;
  return b_null();
}

BValue b_random_number(BLoc loc) {
  (void)loc;
  return b_num(next_random());
}

BValue b_random_integer(BValue minimum, BValue maximum, BLoc loc) {
  double lo = b_need_whole(minimum, "random.integer", "minimum", loc);
  double hi = b_need_whole(maximum, "random.integer", "maximum", loc);
  if (lo > hi) {
    b_fail("random.integer needs a minimum that is not larger than the maximum.",
           "Put the smaller number first, like random.integer(1, 6).", loc, "runtime");
  }
  if (hi - lo > 4294967295.0) {
    b_fail("That range is too large for random.integer.", "Use a smaller range.", loc, "runtime");
  }
  return b_num(floor(next_random() * (hi - lo + 1)) + lo);
}

BValue b_random_pick(BValue list, BLoc loc) {
  BList *l = b_need_list(list, "random.pick", "list", loc);
  if (l->len == 0) {
    b_fail("random.pick cannot use an empty list.", "Add at least one item to the list before you pick.", loc, "runtime");
  }
  int idx = (int)floor(next_random() * l->len);
  if (idx >= l->len) idx = l->len - 1;
  return l->items[idx];
}

BValue b_random_shuffle(BValue list, BLoc loc) {
  BList *l = b_need_list(list, "random.shuffle", "list", loc);
  BValue out = b_list_new();
  for (int i = 0; i < l->len; i += 1) b_list_add(out.as.list, l->items[i]);
  BList *c = out.as.list;
  for (int i = c->len - 1; i > 0; i -= 1) {
    int j = (int)floor(next_random() * (i + 1));
    if (j > i) j = i;
    BValue tmp = c->items[i];
    c->items[i] = c->items[j];
    c->items[j] = tmp;
  }
  return out;
}

/* Time ------------------------------------------------------------------- */

static double now_ms_value(void) {
  struct timespec ts;
  clock_gettime(CLOCK_REALTIME, &ts);
  return (double)ts.tv_sec * 1000.0 + (double)ts.tv_nsec / 1000000.0;
}

BValue b_time_now_ms(BLoc loc) {
  (void)loc;
  return b_num(now_ms_value());
}

BValue b_time_sleep(BValue milliseconds, BLoc loc) {
  double ms = b_need_number(milliseconds, "time.sleep", "milliseconds", loc);
  if (ms < 0) {
    b_fail("time.sleep needs a number of milliseconds that is 0 or more.", "Use 0 or a larger number.", loc, "runtime");
  }
  struct timespec req;
  req.tv_sec = (time_t)(ms / 1000.0);
  req.tv_nsec = (long)((ms - (double)req.tv_sec * 1000.0) * 1000000.0);
  if (req.tv_nsec < 0) req.tv_nsec = 0;
  if (req.tv_nsec > 999999999L) req.tv_nsec = 999999999L;
  while (nanosleep(&req, &req) == -1 && errno == EINTR) {
  }
  return b_null();
}

static void civil_from_days_local(long long z, long long *y, int *m, int *d) {
  z += 719468;
  long long era = (z >= 0 ? z : z - 146096) / 146097;
  unsigned doe = (unsigned)(z - era * 146097);
  unsigned yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
  long long yy = (long long)yoe + era * 400;
  unsigned doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
  unsigned mp = (5 * doy + 2) / 153;
  unsigned dd = doy - (153 * mp + 2) / 5 + 1;
  unsigned mm = mp + (mp < 10 ? 3u : (unsigned)-9);
  *y = yy + (mm <= 2 ? 1 : 0);
  *m = (int)mm;
  *d = (int)dd;
}

static long long days_from_civil_local(long long y, int m, int d) {
  y -= m <= 2 ? 1 : 0;
  long long era = (y >= 0 ? y : y - 399) / 400;
  unsigned yoe = (unsigned)(y - era * 400);
  unsigned doy = (unsigned)((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1);
  unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
  return era * 146097 + (long long)doe - 719468;
}

BValue b_time_iso(BValue milliseconds, BLoc loc) {
  double ms = b_need_number(milliseconds, "time.iso", "milliseconds", loc);
  if (!isfinite(ms) || fabs(ms) > 8.64e15) {
    b_fail("time.iso cannot read that time value.",
           "Pass a time from time.now_ms(), or a normal millisecond value.", loc, "runtime");
  }
  long long t = (long long)(ms >= 0 ? floor(ms) : ceil(ms));
  long long days = t / 86400000;
  long long rem = t % 86400000;
  if (rem < 0) {
    rem += 86400000;
    days -= 1;
  }
  long long year;
  int month;
  int day;
  civil_from_days_local(days, &year, &month, &day);
  if (year < 0 || year > 9999) {
    b_fail("time.iso cannot read that time value.",
           "Pass a time from time.now_ms(), or a normal millisecond value.", loc, "runtime");
  }
  int hour = (int)(rem / 3600000);
  rem %= 3600000;
  int minute = (int)(rem / 60000);
  rem %= 60000;
  int second = (int)(rem / 1000);
  int milli = (int)(rem % 1000);
  char buf[64];
  snprintf(buf, sizeof(buf), "%04lld-%02d-%02dT%02d:%02d:%02d.%03dZ",
           year, month, day, hour, minute, second, milli);
  return b_str(buf);
}

/* Date ------------------------------------------------------------------- */

static const double DAY_MS = 86400000.0;

static int is_leap(long long year) {
  return (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
}

static int days_in_month(long long year, int month) {
  static const int days[] = {31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
  if (month == 2 && is_leap(year)) return 29;
  return days[month - 1];
}

static double date_from_fields(long long year, int month, int day, int hour, int minute, int second, int milli) {
  long long days = days_from_civil_local(year, month, day);
  long long t = days * 86400000LL + (long long)hour * 3600000LL + (long long)minute * 60000LL +
                (long long)second * 1000LL + milli;
  return (double)t;
}

static BValue date_map_from_ms(double ms) {
  long long t = (long long)(ms >= 0 ? floor(ms) : ceil(ms));
  long long days = t / 86400000;
  long long rem = t % 86400000;
  if (rem < 0) {
    rem += 86400000;
    days -= 1;
  }
  long long year;
  int month;
  int day;
  civil_from_days_local(days, &year, &month, &day);
  int hour = (int)(rem / 3600000);
  rem %= 3600000;
  int minute = (int)(rem / 60000);
  rem %= 60000;
  int second = (int)(rem / 1000);
  int milli = (int)(rem % 1000);
  BValue map = b_map_new();
  b_map_put(map.as.map, "year", b_num((double)year));
  b_map_put(map.as.map, "month", b_num(month));
  b_map_put(map.as.map, "day", b_num(day));
  b_map_put(map.as.map, "hour", b_num(hour));
  b_map_put(map.as.map, "minute", b_num(minute));
  b_map_put(map.as.map, "second", b_num(second));
  b_map_put(map.as.map, "millisecond", b_num(milli));
  return map;
}

static void date_need_field(BValue v, const char *fn, const char *name, int low, int high, double *out, BLoc loc) {
  double n = b_need_whole(v, fn, name, loc);
  if (n < low || n > high) {
    char numbuf[64];
    b_format_number(n, numbuf, sizeof(numbuf));
    char msg[192];
    snprintf(msg, sizeof(msg), "%s needs a %s from %d to %d, but it got %s.", fn, name, low, high, numbuf);
    char hint[128];
    snprintf(hint, sizeof(hint), "Use a %s from %d to %d.", name, low, high);
    b_fail(msg, hint, loc, "runtime");
  }
  *out = n;
}

static double date_build_fields(BValue yearV, BValue monthV, BValue dayV, BValue hourV, BValue minuteV, BValue secondV, BValue milliV, BLoc loc, const char *fn) {
  double y, mo, d, h, mi, s, ms;
  date_need_field(yearV, fn, "year", 1000, 9999, &y, loc);
  date_need_field(monthV, fn, "month", 1, 12, &mo, loc);
  date_need_field(dayV, fn, "day", 1, 31, &d, loc);
  date_need_field(hourV, fn, "hour", 0, 23, &h, loc);
  date_need_field(minuteV, fn, "minute", 0, 59, &mi, loc);
  date_need_field(secondV, fn, "second", 0, 59, &s, loc);
  date_need_field(milliV, fn, "millisecond", 0, 999, &ms, loc);
  if ((int)d > days_in_month((long long)y, (int)mo)) {
    char msg[192];
    snprintf(msg, sizeof(msg), "%s cannot make %d-%d-%d, because that day is not on the calendar.", fn, (int)y, (int)mo, (int)d);
    b_fail(msg, "Check the month and the day. For example, February has 28 or 29 days.", loc, "runtime");
  }
  return date_from_fields((long long)y, (int)mo, (int)d, (int)h, (int)mi, (int)s, (int)ms);
}

static BValue map_field_or_undef(BMap *m, const char *key) {
  int idx = b_map_find(m, key, (int)strlen(key));
  if (idx < 0) return b_undef();
  BValue v = m->entries[idx].value;
  if (v.tag == T_UNDEF) return b_undef();
  return v;
}

static double date_ms_of(BValue value, const char *fn, const char *paramName, BLoc loc) {
  if (value.tag != T_MAP) {
    char msg[192];
    snprintf(msg, sizeof(msg), "%s needs a date for '%s', but it got %s.", fn, paramName, b_type_of(value));
    b_fail(msg, "Make a date with date.now(), date.parse(text), or date.make(year, month, day).", loc, "type");
  }
  BMap *m = value.as.map;
  BValue y = map_field_or_undef(m, "year");
  BValue mo = map_field_or_undef(m, "month");
  BValue d = map_field_or_undef(m, "day");
  if (y.tag != T_NUM || mo.tag != T_NUM || d.tag != T_NUM) {
    char msg[192];
    snprintf(msg, sizeof(msg), "%s needs a date for '%s', but it got %s.", fn, paramName, b_type_of(value));
    b_fail(msg, "Make a date with date.now(), date.parse(text), or date.make(year, month, day).", loc, "type");
  }
  BValue h = map_field_or_undef(m, "hour");
  BValue mi = map_field_or_undef(m, "minute");
  BValue s = map_field_or_undef(m, "second");
  BValue ms = map_field_or_undef(m, "millisecond");
  if (h.tag == T_UNDEF) h = b_num(0);
  if (mi.tag == T_UNDEF) mi = b_num(0);
  if (s.tag == T_UNDEF) s = b_num(0);
  if (ms.tag == T_UNDEF) ms = b_num(0);
  return date_build_fields(y, mo, d, h, mi, s, ms, loc, fn);
}

static BValue date_result_from_ms(double ms, BLoc loc, const char *fn) {
  long long t = (long long)(ms >= 0 ? floor(ms) : ceil(ms));
  long long days = t / 86400000;
  if (t < 0 && t % 86400000 != 0) days -= 1;
  long long year;
  int month;
  int day;
  civil_from_days_local(days, &year, &month, &day);
  if (!isfinite(ms) || year < 1000 || year > 9999) {
    char msg[160];
    snprintf(msg, sizeof(msg), "%s went outside the years 1000 to 9999.", fn);
    b_fail(msg, "Use a smaller change, or a date closer to today.", loc, "runtime");
  }
  return date_map_from_ms(ms);
}

BValue b_date_now(BLoc loc) {
  (void)loc;
  return date_map_from_ms(now_ms_value());
}

BValue b_date_make(BValue year, BValue month, BValue day, BValue hour, BValue minute, BValue second, BLoc loc) {
  if (hour.tag == T_UNDEF) hour = b_num(0);
  if (minute.tag == T_UNDEF) minute = b_num(0);
  if (second.tag == T_UNDEF) second = b_num(0);
  double ms = date_build_fields(year, month, day, hour, minute, second, b_num(0), loc, "date.make");
  return date_map_from_ms(ms);
}

static int read_digits(const char *s, int n, int at, int count, int *out) {
  if (at + count > n) return 0;
  int value = 0;
  for (int i = 0; i < count; i += 1) {
    char c = s[at + i];
    if (c < '0' || c > '9') return 0;
    value = value * 10 + (c - '0');
  }
  *out = value;
  return 1;
}

BValue b_date_parse(BValue text, BLoc loc) {
  BStr *t = b_need_str(text, "date.parse", "text", loc);
  int a = 0;
  int b = t->len;
  while (a < b && is_space_byte(t->data[a])) a += 1;
  while (b > a && is_space_byte(t->data[b - 1])) b -= 1;
  const char *s = t->data + a;
  int n = b - a;
  int year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0, milli = 0;
  int ok = 0;
  if (n >= 10 && read_digits(s, n, 0, 4, &year) && s[4] == '-' &&
      read_digits(s, n, 5, 2, &month) && s[7] == '-' && read_digits(s, n, 8, 2, &day)) {
    int i = 10;
    ok = 1;
    if (i < n) {
      if (s[i] != 'T' && s[i] != 't' && s[i] != ' ') {
        ok = 0;
      } else {
        i += 1;
        if (!(i + 5 <= n && read_digits(s, n, i, 2, &hour) && s[i + 2] == ':' && read_digits(s, n, i + 3, 2, &minute))) {
          ok = 0;
        } else {
          i += 5;
          if (i < n && s[i] == ':') {
            i += 1;
            if (!(i + 2 <= n && read_digits(s, n, i, 2, &second))) {
              ok = 0;
            } else {
              i += 2;
            }
          }
          if (ok && i < n && s[i] == '.') {
            i += 1;
            int start = i;
            int value = 0;
            while (i < n && s[i] >= '0' && s[i] <= '9' && i - start < 3) {
              value = value * 10 + (s[i] - '0');
              i += 1;
            }
            int digits = i - start;
            if (digits < 1 || (i < n && s[i] >= '0' && s[i] <= '9')) {
              ok = 0;
            } else {
              if (digits == 1) value *= 100;
              else if (digits == 2) value *= 10;
              milli = value;
            }
          }
          if (ok && i < n && (s[i] == 'Z' || s[i] == 'z')) i += 1;
          if (i != n) ok = 0;
        }
      }
    }
  }
  if (!ok) {
    char msg[256];
    snprintf(msg, sizeof(msg), "date.parse cannot read '%s'.", t->data);
    b_fail(msg, "Use a date like \"2027-01-02\" or \"2027-01-02 15:30\".", loc, "runtime");
  }
  double ms = date_build_fields(b_num(year), b_num(month), b_num(day), b_num(hour), b_num(minute), b_num(second), b_num(milli), loc, "date.parse");
  return date_map_from_ms(ms);
}

static void pad_num_into(BBuf *out, long long value, int width) {
  char buf[32];
  if (width == 4) snprintf(buf, sizeof(buf), "%04lld", value);
  else if (width == 3) snprintf(buf, sizeof(buf), "%03lld", value);
  else snprintf(buf, sizeof(buf), "%02lld", value);
  b_buf_adds(out, buf);
}

BValue b_date_format(BValue when, BValue pattern, BLoc loc) {
  double ms = date_ms_of(when, "date.format", "when", loc);
  BValue pat = pattern;
  if (pat.tag == T_UNDEF) pat = b_str("YYYY-MM-DD HH:mm:ss");
  BStr *p = b_need_str(pat, "date.format", "pattern", loc);
  long long t = (long long)floor(ms);
  long long days = t / 86400000;
  long long rem = t % 86400000;
  if (rem < 0) {
    rem += 86400000;
    days -= 1;
  }
  long long year;
  int month;
  int day;
  civil_from_days_local(days, &year, &month, &day);
  int hour = (int)(rem / 3600000);
  rem %= 3600000;
  int minute = (int)(rem / 60000);
  rem %= 60000;
  int second = (int)(rem / 1000);
  int milli = (int)(rem % 1000);
  BBuf out;
  b_buf_init(&out);
  int i = 0;
  while (i < p->len) {
    const char *s = p->data + i;
    int left = p->len - i;
    if (left >= 4 && memcmp(s, "YYYY", 4) == 0) {
      pad_num_into(&out, year, 4);
      i += 4;
    } else if (left >= 2 && memcmp(s, "YY", 2) == 0) {
      pad_num_into(&out, ((year % 100) + 100) % 100, 2);
      i += 2;
    } else if (left >= 2 && memcmp(s, "MM", 2) == 0) {
      pad_num_into(&out, month, 2);
      i += 2;
    } else if (left >= 2 && memcmp(s, "DD", 2) == 0) {
      pad_num_into(&out, day, 2);
      i += 2;
    } else if (left >= 2 && memcmp(s, "HH", 2) == 0) {
      pad_num_into(&out, hour, 2);
      i += 2;
    } else if (left >= 2 && memcmp(s, "mm", 2) == 0) {
      pad_num_into(&out, minute, 2);
      i += 2;
    } else if (left >= 2 && memcmp(s, "ss", 2) == 0) {
      pad_num_into(&out, second, 2);
      i += 2;
    } else if (left >= 3 && memcmp(s, "SSS", 3) == 0) {
      pad_num_into(&out, milli, 3);
      i += 3;
    } else {
      b_buf_addc(&out, p->data[i]);
      i += 1;
    }
  }
  return b_buf_value(&out);
}

BValue b_date_add_days(BValue when, BValue days, BLoc loc) {
  double ms = date_ms_of(when, "date.add_days", "when", loc);
  double d = b_need_number(days, "date.add_days", "days", loc);
  return date_result_from_ms(ms + d * DAY_MS, loc, "date.add_days");
}

BValue b_date_days_between(BValue first, BValue second, BLoc loc) {
  double a = date_ms_of(first, "date.days_between", "first", loc);
  double b = date_ms_of(second, "date.days_between", "second", loc);
  return b_num(trunc((b - a) / DAY_MS));
}

BValue b_date_compare(BValue first, BValue second, BLoc loc) {
  double a = date_ms_of(first, "date.compare", "first", loc);
  double b = date_ms_of(second, "date.compare", "second", loc);
  return b_num(a < b ? -1 : (a > b ? 1 : 0));
}

/* Regex ------------------------------------------------------------------ */

static const char *translate_pattern(const char *pat, BLoc loc) {
  (void)loc;
  BBuf out;
  b_buf_init(&out);
  for (const char *p = pat; *p; p += 1) {
    if (*p == '\\' && p[1] != '\0') {
      char c = p[1];
      if (c == 'd') { b_buf_adds(&out, "[0-9]"); p += 1; continue; }
      if (c == 'D') { b_buf_adds(&out, "[^0-9]"); p += 1; continue; }
      if (c == 'w') { b_buf_adds(&out, "[A-Za-z0-9_]"); p += 1; continue; }
      if (c == 'W') { b_buf_adds(&out, "[^A-Za-z0-9_]"); p += 1; continue; }
      if (c == 's') { b_buf_adds(&out, "[ \\t\\n\\r\\f\\v]"); p += 1; continue; }
      if (c == 'S') { b_buf_adds(&out, "[^ \\t\\n\\r\\f\\v]"); p += 1; continue; }
      b_buf_addc(&out, '\\');
      b_buf_addc(&out, c);
      p += 1;
      continue;
    }
    b_buf_addc(&out, *p);
  }
  BValue v = b_buf_value(&out);
  return v.as.str->data;
}

static int regex_flag_bits(BValue flagsV, const char *fnName, BLoc loc, int *ok) {
  *ok = 1;
  int cflags = REG_EXTENDED;
  if (flagsV.tag == T_UNDEF) return cflags;
  BStr *f = b_need_str(flagsV, fnName, "flags", loc);
  for (int i = 0; i < f->len; i += 1) {
    char c = f->data[i];
    if (c == 'i') cflags |= REG_ICASE;
    else if (c == 'm') cflags |= REG_NEWLINE;
    else if (c == 'g') {
      /* Global is used by the caller. */
    } else if (c == 's' || c == 'u' || c == 'y') {
      char msg[160];
      snprintf(msg, sizeof(msg), "%s does not support the flag '%c' in a native build.", fnName, c);
      b_fail(msg, "Use flags like \"i\" for any case, \"m\" for line mode, or leave flags out.", loc, "runtime");
    } else {
      char msg[160];
      snprintf(msg, sizeof(msg), "%s does not know the flags '%s'.", fnName, f->data);
      b_fail(msg, "Use flags like \"i\" for any case, \"m\" for line mode, or leave flags out.", loc, "runtime");
    }
  }
  return cflags;
}

static regex_t *compile_regex(BValue pattern, BValue flags, const char *fnName, BLoc loc, int *cflagsOut) {
  BStr *pat = b_need_str(pattern, fnName, "pattern", loc);
  int ok = 1;
  int cflags = regex_flag_bits(flags, fnName, loc, &ok);
  if (cflagsOut != NULL) *cflagsOut = cflags;
  const char *translated = translate_pattern(pat->data, loc);
  regex_t *re = (regex_t *)malloc(sizeof(regex_t));
  if (re == NULL) b_fail("Out of memory.", "Use a smaller pattern.", loc, "runtime");
  int rc = regcomp(re, translated, cflags);
  if (rc != 0) {
    char msg[256];
    snprintf(msg, sizeof(msg), "%s cannot use the pattern '%s'.", fnName, pat->data);
    b_fail(msg, "Check the pattern. Use regex.escape(text) to put normal text in a pattern.", loc, "runtime");
  }
  return re;
}

static void regfree_ptr(regex_t *re) {
  regfree(re);
  free(re);
}

BValue b_regex_test(BValue text, BValue pattern, BValue flags, BLoc loc) {
  BStr *t = b_need_str(text, "regex.test", "text", loc);
  regex_t *re = compile_regex(pattern, flags, "regex.test", loc, NULL);
  int rc = regexec(re, t->data, 0, NULL, 0);
  regfree_ptr(re);
  return b_bool(rc == 0);
}

BValue b_regex_find(BValue text, BValue pattern, BValue flags, BLoc loc) {
  BStr *t = b_need_str(text, "regex.find", "text", loc);
  regex_t *re = compile_regex(pattern, flags, "regex.find", loc, NULL);
  regmatch_t pm[1];
  int rc = regexec(re, t->data, 1, pm, 0);
  if (rc != 0) {
    regfree_ptr(re);
    return b_null();
  }
  BValue out = b_str_n(t->data + pm[0].rm_so, (int)(pm[0].rm_eo - pm[0].rm_so));
  regfree_ptr(re);
  return out;
}

BValue b_regex_find_all(BValue text, BValue pattern, BValue flags, BLoc loc) {
  BStr *t = b_need_str(text, "regex.find_all", "text", loc);
  regex_t *re = compile_regex(pattern, flags, "regex.find_all", loc, NULL);
  BValue out = b_list_new();
  int offset = 0;
  while (offset <= t->len) {
    regmatch_t pm[1];
    int rc = regexec(re, t->data + offset, 1, pm, 0);
    if (rc != 0) break;
    int start = offset + (int)pm[0].rm_so;
    int end = offset + (int)pm[0].rm_eo;
    b_list_add(out.as.list, b_str_n(t->data + start, end - start));
    if (end == start) {
      if (end >= t->len) break;
      int step = 1;
      while (end + step < t->len && ((unsigned char)t->data[end + step] & 0xC0) == 0x80) step += 1;
      offset = end + step;
    } else {
      offset = end;
    }
  }
  regfree_ptr(re);
  return out;
}

BValue b_regex_groups(BValue text, BValue pattern, BValue flags, BLoc loc) {
  BStr *t = b_need_str(text, "regex.groups", "text", loc);
  regex_t *re = compile_regex(pattern, flags, "regex.groups", loc, NULL);
  size_t count = re->re_nsub + 1;
  regmatch_t *pm = (regmatch_t *)malloc(sizeof(regmatch_t) * count);
  if (pm == NULL) b_fail("Out of memory.", "Use a smaller pattern.", loc, "runtime");
  int rc = regexec(re, t->data, count, pm, 0);
  if (rc != 0) {
    free(pm);
    regfree_ptr(re);
    return b_null();
  }
  BValue out = b_list_new();
  for (size_t i = 1; i < count; i += 1) {
    if (pm[i].rm_so < 0) b_list_add(out.as.list, b_null());
    else b_list_add(out.as.list, b_str_n(t->data + pm[i].rm_so, (int)(pm[i].rm_eo - pm[i].rm_so)));
  }
  free(pm);
  regfree_ptr(re);
  return out;
}

static void add_replacement(BBuf *out, const char *repl, int rlen, BStr *text, regmatch_t *pm, size_t count) {
  for (int i = 0; i < rlen; i += 1) {
    if (repl[i] == '$' && i + 1 < rlen) {
      char c = repl[i + 1];
      if (c == '$') {
        b_buf_addc(out, '$');
        i += 1;
        continue;
      }
      if (c == '&') {
        b_buf_add(out, text->data + pm[0].rm_so, (size_t)(pm[0].rm_eo - pm[0].rm_so));
        i += 1;
        continue;
      }
      if (c >= '0' && c <= '9') {
        size_t idx = (size_t)(c - '0');
        if (idx < count && pm[idx].rm_so >= 0) {
          b_buf_add(out, text->data + pm[idx].rm_so, (size_t)(pm[idx].rm_eo - pm[idx].rm_so));
          i += 1;
          continue;
        }
      }
    }
    b_buf_addc(out, repl[i]);
  }
}

BValue b_regex_replace(BValue text, BValue pattern, BValue replacement, BValue flags, BLoc loc) {
  BStr *t = b_need_str(text, "regex.replace", "text", loc);
  BStr *repl = b_need_str(replacement, "regex.replace", "replacement", loc);
  regex_t *re = compile_regex(pattern, flags, "regex.replace", loc, NULL);
  size_t count = re->re_nsub + 1;
  regmatch_t *pm = (regmatch_t *)malloc(sizeof(regmatch_t) * count);
  if (pm == NULL) b_fail("Out of memory.", "Use a smaller pattern.", loc, "runtime");
  BBuf out;
  b_buf_init(&out);
  int offset = 0;
  int last = 0;
  while (offset <= t->len) {
    int rc = regexec(re, t->data + offset, count, pm, 0);
    if (rc != 0) break;
    for (size_t i = 0; i < count; i += 1) {
      if (pm[i].rm_so >= 0) {
        pm[i].rm_so += offset;
        pm[i].rm_eo += offset;
      }
    }
    int start = (int)pm[0].rm_so;
    int end = (int)pm[0].rm_eo;
    b_buf_add(&out, t->data + last, (size_t)(start - last));
    add_replacement(&out, repl->data, repl->len, t, pm, count);
    last = end;
    if (end == start) {
      if (end >= t->len) {
        offset = t->len + 1;
        break;
      }
      int step = 1;
      while (end + step < t->len && ((unsigned char)t->data[end + step] & 0xC0) == 0x80) step += 1;
      b_buf_add(&out, t->data + end, (size_t)step);
      last = end + step;
      offset = end + step;
    } else {
      offset = end;
    }
  }
  b_buf_add(&out, t->data + last, (size_t)(t->len - last));
  free(pm);
  regfree_ptr(re);
  return b_buf_value(&out);
}

BValue b_regex_split(BValue text, BValue pattern, BValue flags, BLoc loc) {
  BStr *t = b_need_str(text, "regex.split", "text", loc);
  regex_t *re = compile_regex(pattern, flags, "regex.split", loc, NULL);
  BValue out = b_list_new();
  int offset = 0;
  int last = 0;
  while (offset <= t->len) {
    regmatch_t pm[1];
    int rc = regexec(re, t->data + offset, 1, pm, 0);
    if (rc != 0) break;
    int start = offset + (int)pm[0].rm_so;
    int end = offset + (int)pm[0].rm_eo;
    if (end == start) {
      if (start >= t->len) break;
      int step = 1;
      while (start + step < t->len && ((unsigned char)t->data[start + step] & 0xC0) == 0x80) step += 1;
      offset = start + step;
      continue;
    }
    b_list_add(out.as.list, b_str_n(t->data + last, start - last));
    last = end;
    offset = end;
  }
  b_list_add(out.as.list, b_str_n(t->data + last, t->len - last));
  regfree_ptr(re);
  return out;
}

BValue b_regex_escape(BValue text, BLoc loc) {
  BStr *t = b_need_str(text, "regex.escape", "text", loc);
  BBuf out;
  b_buf_init(&out);
  for (int i = 0; i < t->len; i += 1) {
    char c = t->data[i];
    if (c == '.' || c == '*' || c == '+' || c == '?' || c == '^' || c == '$' ||
        c == '{' || c == '}' || c == '(' || c == ')' || c == '|' || c == '[' ||
        c == ']' || c == '\\') {
      b_buf_addc(&out, '\\');
    }
    b_buf_addc(&out, c);
  }
  return b_buf_value(&out);
}

/* JSON ------------------------------------------------------------------- */

static void json_fail(BLoc loc) {
  b_fail("This text is not valid JSON.",
         "Check quotes, commas, and brackets. JSON text must use double quotes for keys and text.",
         loc, "runtime");
}

typedef struct {
  const char *s;
  int n;
  int i;
  BLoc loc;
  int depth;
} JParser;

static void jp_skip(JParser *p) {
  while (p->i < p->n && (p->s[p->i] == ' ' || p->s[p->i] == '\t' || p->s[p->i] == '\n' || p->s[p->i] == '\r')) p->i += 1;
}

static BValue jp_value(JParser *p);

static void utf8_put(BBuf *out, unsigned int cp) {
  if (cp <= 0x7F) {
    b_buf_addc(out, (char)cp);
  } else if (cp <= 0x7FF) {
    b_buf_addc(out, (char)(0xC0 | (cp >> 6)));
    b_buf_addc(out, (char)(0x80 | (cp & 0x3F)));
  } else if (cp <= 0xFFFF) {
    b_buf_addc(out, (char)(0xE0 | (cp >> 12)));
    b_buf_addc(out, (char)(0x80 | ((cp >> 6) & 0x3F)));
    b_buf_addc(out, (char)(0x80 | (cp & 0x3F)));
  } else {
    b_buf_addc(out, (char)(0xF0 | (cp >> 18)));
    b_buf_addc(out, (char)(0x80 | ((cp >> 12) & 0x3F)));
    b_buf_addc(out, (char)(0x80 | ((cp >> 6) & 0x3F)));
    b_buf_addc(out, (char)(0x80 | (cp & 0x3F)));
  }
}

static int hex4(const char *s, int at, unsigned int *out) {
  unsigned int v = 0;
  for (int i = 0; i < 4; i += 1) {
    char c = s[at + i];
    v <<= 4;
    if (c >= '0' && c <= '9') v |= (unsigned int)(c - '0');
    else if (c >= 'a' && c <= 'f') v |= (unsigned int)(c - 'a' + 10);
    else if (c >= 'A' && c <= 'F') v |= (unsigned int)(c - 'A' + 10);
    else return 0;
  }
  *out = v;
  return 1;
}

static BValue jp_string(JParser *p) {
  if (p->i >= p->n || p->s[p->i] != '"') json_fail(p->loc);
  p->i += 1;
  BBuf out;
  b_buf_init(&out);
  while (p->i < p->n) {
    unsigned char c = (unsigned char)p->s[p->i];
    if (c == '"') {
      p->i += 1;
      return b_buf_value(&out);
    }
    if (c < 0x20) json_fail(p->loc);
    if (c == '\\') {
      p->i += 1;
      if (p->i >= p->n) json_fail(p->loc);
      char e = p->s[p->i];
      p->i += 1;
      if (e == '"') b_buf_addc(&out, '"');
      else if (e == '\\') b_buf_addc(&out, '\\');
      else if (e == '/') b_buf_addc(&out, '/');
      else if (e == 'b') b_buf_addc(&out, '\b');
      else if (e == 'f') b_buf_addc(&out, '\f');
      else if (e == 'n') b_buf_addc(&out, '\n');
      else if (e == 'r') b_buf_addc(&out, '\r');
      else if (e == 't') b_buf_addc(&out, '\t');
      else if (e == 'u') {
        unsigned int cp = 0;
        if (p->i + 4 > p->n || !hex4(p->s, p->i, &cp)) json_fail(p->loc);
        p->i += 4;
        if (cp >= 0xD800 && cp <= 0xDBFF && p->i + 6 <= p->n && p->s[p->i] == '\\' && p->s[p->i + 1] == 'u') {
          unsigned int low = 0;
          if (hex4(p->s, p->i + 2, &low) && low >= 0xDC00 && low <= 0xDFFF) {
            cp = 0x10000 + ((cp - 0xD800) << 10) + (low - 0xDC00);
            p->i += 6;
          }
        }
        utf8_put(&out, cp);
      } else {
        json_fail(p->loc);
      }
      continue;
    }
    b_buf_addc(&out, (char)c);
    p->i += 1;
  }
  json_fail(p->loc);
  return b_null();
}

static BValue jp_number(JParser *p) {
  int start = p->i;
  if (p->i < p->n && p->s[p->i] == '-') p->i += 1;
  if (p->i >= p->n) json_fail(p->loc);
  if (p->s[p->i] == '0') {
    p->i += 1;
  } else if (p->s[p->i] >= '1' && p->s[p->i] <= '9') {
    while (p->i < p->n && p->s[p->i] >= '0' && p->s[p->i] <= '9') p->i += 1;
  } else {
    json_fail(p->loc);
  }
  if (p->i < p->n && p->s[p->i] == '.') {
    p->i += 1;
    int digits = 0;
    while (p->i < p->n && p->s[p->i] >= '0' && p->s[p->i] <= '9') {
      p->i += 1;
      digits += 1;
    }
    if (digits == 0) json_fail(p->loc);
  }
  if (p->i < p->n && (p->s[p->i] == 'e' || p->s[p->i] == 'E')) {
    p->i += 1;
    if (p->i < p->n && (p->s[p->i] == '+' || p->s[p->i] == '-')) p->i += 1;
    int digits = 0;
    while (p->i < p->n && p->s[p->i] >= '0' && p->s[p->i] <= '9') {
      p->i += 1;
      digits += 1;
    }
    if (digits == 0) json_fail(p->loc);
  }
  char *tok = b_memdup(p->s + start, (size_t)(p->i - start));
  double value = strtod(tok, NULL);
  if (!isfinite(value)) json_fail(p->loc);
  return b_num(value);
}

static BValue jp_value(JParser *p) {
  jp_skip(p);
  if (p->i >= p->n) json_fail(p->loc);
  char c = p->s[p->i];
  if (c == '"') return jp_string(p);
  if (c == '{') {
    if (p->depth > 200) json_fail(p->loc);
    p->i += 1;
    p->depth += 1;
    BValue map = b_map_new();
    jp_skip(p);
    if (p->i < p->n && p->s[p->i] == '}') {
      p->i += 1;
      p->depth -= 1;
      return map;
    }
    while (1) {
      jp_skip(p);
      BValue key = jp_string(p);
      jp_skip(p);
      if (p->i >= p->n || p->s[p->i] != ':') json_fail(p->loc);
      p->i += 1;
      BValue val = jp_value(p);
      b_map_put_n(map.as.map, key.as.str->data, key.as.str->len, val);
      jp_skip(p);
      if (p->i < p->n && p->s[p->i] == ',') {
        p->i += 1;
        continue;
      }
      if (p->i < p->n && p->s[p->i] == '}') {
        p->i += 1;
        break;
      }
      json_fail(p->loc);
    }
    p->depth -= 1;
    return map;
  }
  if (c == '[') {
    if (p->depth > 200) json_fail(p->loc);
    p->i += 1;
    p->depth += 1;
    BValue list = b_list_new();
    jp_skip(p);
    if (p->i < p->n && p->s[p->i] == ']') {
      p->i += 1;
      p->depth -= 1;
      return list;
    }
    while (1) {
      BValue val = jp_value(p);
      b_list_add(list.as.list, val);
      jp_skip(p);
      if (p->i < p->n && p->s[p->i] == ',') {
        p->i += 1;
        continue;
      }
      if (p->i < p->n && p->s[p->i] == ']') {
        p->i += 1;
        break;
      }
      json_fail(p->loc);
    }
    p->depth -= 1;
    return list;
  }
  if (c == 't') {
    if (p->i + 4 <= p->n && memcmp(p->s + p->i, "true", 4) == 0) {
      p->i += 4;
      return b_bool(1);
    }
    json_fail(p->loc);
  }
  if (c == 'f') {
    if (p->i + 5 <= p->n && memcmp(p->s + p->i, "false", 5) == 0) {
      p->i += 5;
      return b_bool(0);
    }
    json_fail(p->loc);
  }
  if (c == 'n') {
    if (p->i + 4 <= p->n && memcmp(p->s + p->i, "null", 4) == 0) {
      p->i += 4;
      return b_null();
    }
    json_fail(p->loc);
  }
  if (c == '-' || (c >= '0' && c <= '9')) return jp_number(p);
  json_fail(p->loc);
  return b_null();
}

BValue b_json_parse(BValue text, BLoc loc) {
  BStr *t = b_need_str(text, "json.parse", "text", loc);
  JParser p;
  p.s = t->data;
  p.n = t->len;
  p.i = 0;
  p.loc = loc;
  p.depth = 0;
  BValue out = jp_value(&p);
  jp_skip(&p);
  if (p.i != p.n) json_fail(loc);
  return out;
}

static void json_string_into(BBuf *out, const char *s, int len) {
  b_buf_addc(out, '"');
  for (int i = 0; i < len; i += 1) {
    unsigned char c = (unsigned char)s[i];
    if (c == '"') b_buf_adds(out, "\\\"");
    else if (c == '\\') b_buf_adds(out, "\\\\");
    else if (c == '\b') b_buf_adds(out, "\\b");
    else if (c == '\f') b_buf_adds(out, "\\f");
    else if (c == '\n') b_buf_adds(out, "\\n");
    else if (c == '\r') b_buf_adds(out, "\\r");
    else if (c == '\t') b_buf_adds(out, "\\t");
    else if (c < 0x20) {
      char tmp[8];
      snprintf(tmp, sizeof(tmp), "\\u%04x", c);
      b_buf_adds(out, tmp);
    } else {
      b_buf_addc(out, (char)c);
    }
  }
  b_buf_addc(out, '"');
}

static void json_indent(BBuf *out, int depth) {
  for (int i = 0; i < depth; i += 1) b_buf_adds(out, "  ");
}

static void stringify_into(BBuf *out, BValue v, int pretty, int depth, const void **seen, int *nseen, BLoc loc) {
  switch (v.tag) {
    case T_NULL:
      b_buf_adds(out, "null");
      return;
    case T_BOOL:
      b_buf_adds(out, v.as.b ? "true" : "false");
      return;
    case T_NUM: {
      char buf[64];
      b_format_number(v.as.num, buf, sizeof(buf));
      b_buf_adds(out, buf);
      return;
    }
    case T_STR:
      json_string_into(out, v.as.str->data, v.as.str->len);
      return;
    case T_LIST: {
      const void *p = (const void *)v.as.list;
      for (int i = 0; i < *nseen; i += 1) {
        if (seen[i] == p) {
          b_fail("This value contains itself, so it cannot be written as JSON.",
                 "Remove the loop from the value before you write it.", loc, "runtime");
        }
      }
      if (*nseen < 256) seen[(*nseen)++] = p;
      if (v.as.list->len == 0) {
        b_buf_adds(out, "[]");
      } else if (!pretty) {
        b_buf_addc(out, '[');
        for (int i = 0; i < v.as.list->len; i += 1) {
          if (i > 0) b_buf_addc(out, ',');
          stringify_into(out, v.as.list->items[i], pretty, depth + 1, seen, nseen, loc);
        }
        b_buf_addc(out, ']');
      } else {
        b_buf_adds(out, "[\n");
        for (int i = 0; i < v.as.list->len; i += 1) {
          json_indent(out, depth + 1);
          stringify_into(out, v.as.list->items[i], pretty, depth + 1, seen, nseen, loc);
          if (i + 1 < v.as.list->len) b_buf_addc(out, ',');
          b_buf_addc(out, '\n');
        }
        json_indent(out, depth);
        b_buf_addc(out, ']');
      }
      if (*nseen > 0 && *nseen < 256) *nseen -= 1;
      return;
    }
    case T_MAP: {
      const void *p = (const void *)v.as.map;
      for (int i = 0; i < *nseen; i += 1) {
        if (seen[i] == p) {
          b_fail("This value contains itself, so it cannot be written as JSON.",
                 "Remove the loop from the value before you write it.", loc, "runtime");
        }
      }
      if (*nseen < 256) seen[(*nseen)++] = p;
      if (v.as.map->len == 0) {
        b_buf_adds(out, "{}");
      } else if (!pretty) {
        b_buf_addc(out, '{');
        for (int i = 0; i < v.as.map->len; i += 1) {
          if (i > 0) b_buf_addc(out, ',');
          BEntry *e = &v.as.map->entries[i];
          json_string_into(out, e->key, e->klen);
          b_buf_addc(out, ':');
          stringify_into(out, e->value, pretty, depth + 1, seen, nseen, loc);
        }
        b_buf_addc(out, '}');
      } else {
        b_buf_adds(out, "{\n");
        for (int i = 0; i < v.as.map->len; i += 1) {
          BEntry *e = &v.as.map->entries[i];
          json_indent(out, depth + 1);
          json_string_into(out, e->key, e->klen);
          b_buf_adds(out, ": ");
          stringify_into(out, e->value, pretty, depth + 1, seen, nseen, loc);
          if (i + 1 < v.as.map->len) b_buf_addc(out, ',');
          b_buf_addc(out, '\n');
        }
        json_indent(out, depth);
        b_buf_addc(out, '}');
      }
      if (*nseen > 0 && *nseen < 256) *nseen -= 1;
      return;
    }
    case T_FUNC: {
      char msg[96];
      snprintf(msg, sizeof(msg), "This function value cannot be written as JSON.");
      b_fail(msg, "Use text, numbers, true or false, null, lists, or maps.", loc, "type");
      return;
    }
    default:
      b_buf_adds(out, "null");
      return;
  }
}

BValue b_json_stringify(BValue value, BValue prettyV, BLoc loc) {
  int pretty = 0;
  if (prettyV.tag != T_UNDEF) pretty = b_need_bool_val(prettyV, "json.stringify", "pretty", loc);
  BBuf out;
  b_buf_init(&out);
  const void *seen[256];
  int nseen = 0;
  stringify_into(&out, value, pretty, 0, seen, &nseen, loc);
  return b_buf_value(&out);
}

/* Files ------------------------------------------------------------------ */

static const char *file_hint_errno(int e) {
  if (e == ENOENT) return "Check the path and that the file or folder exists.";
  if (e == EACCES) return "Check that you can read or change this path.";
  if (e == EISDIR) return "That path is a folder. Use a file path.";
  if (e == ENOTDIR) return "Part of that path is a file, not a folder.";
  return "Check the path and try again.";
}

BValue b_files_read_text(BValue path, BLoc loc) {
  BStr *p = b_need_str(path, "files.read_text", "path", loc);
  FILE *f = fopen(p->data, "rb");
  if (f == NULL) {
    int e = errno;
    char msg[256];
    snprintf(msg, sizeof(msg), "I cannot read the file '%s'.", p->data);
    b_fail(msg, file_hint_errno(e), loc, "runtime");
  }
  BBuf out;
  b_buf_init(&out);
  char buf[8192];
  size_t got;
  while ((got = fread(buf, 1, sizeof(buf), f)) > 0) b_buf_add(&out, buf, got);
  if (ferror(f)) {
    int e = errno;
    fclose(f);
    char msg[256];
    snprintf(msg, sizeof(msg), "I cannot read the file '%s'.", p->data);
    b_fail(msg, file_hint_errno(e), loc, "runtime");
  }
  fclose(f);
  return b_buf_value(&out);
}

BValue b_files_write_text(BValue path, BValue text, BLoc loc) {
  BStr *p = b_need_str(path, "files.write_text", "path", loc);
  BStr *t = b_need_str(text, "files.write_text", "text", loc);
  FILE *f = fopen(p->data, "wb");
  if (f == NULL) {
    int e = errno;
    char msg[256];
    snprintf(msg, sizeof(msg), "I cannot write the file '%s'.", p->data);
    b_fail(msg, file_hint_errno(e), loc, "runtime");
  }
  size_t wrote = fwrite(t->data, 1, (size_t)t->len, f);
  int failed = wrote != (size_t)t->len;
  int e = errno;
  if (fclose(f) != 0) failed = 1;
  if (failed) {
    char msg[256];
    snprintf(msg, sizeof(msg), "I cannot write the file '%s'.", p->data);
    b_fail(msg, file_hint_errno(e), loc, "runtime");
  }
  return b_null();
}

BValue b_files_append_text(BValue path, BValue text, BLoc loc) {
  BStr *p = b_need_str(path, "files.append_text", "path", loc);
  BStr *t = b_need_str(text, "files.append_text", "text", loc);
  FILE *f = fopen(p->data, "ab");
  if (f == NULL) {
    int e = errno;
    char msg[256];
    snprintf(msg, sizeof(msg), "I cannot add to the file '%s'.", p->data);
    b_fail(msg, file_hint_errno(e), loc, "runtime");
  }
  size_t wrote = fwrite(t->data, 1, (size_t)t->len, f);
  int failed = wrote != (size_t)t->len;
  int e = errno;
  if (fclose(f) != 0) failed = 1;
  if (failed) {
    char msg[256];
    snprintf(msg, sizeof(msg), "I cannot add to the file '%s'.", p->data);
    b_fail(msg, file_hint_errno(e), loc, "runtime");
  }
  return b_null();
}

BValue b_files_exists(BValue path, BLoc loc) {
  BStr *p = b_need_str(path, "files.exists", "path", loc);
  struct stat st;
  return b_bool(stat(p->data, &st) == 0);
}

static int cmp_strings(const void *a, const void *b) {
  const char *sa = *(const char *const *)a;
  const char *sb = *(const char *const *)b;
  return strcmp(sa, sb);
}

BValue b_files_list(BValue path, BLoc loc) {
  BStr *p = b_need_str(path, "files.list", "path", loc);
  DIR *dir = opendir(p->data);
  if (dir == NULL) {
    int e = errno;
    char msg[256];
    snprintf(msg, sizeof(msg), "I cannot list the folder '%s'.", p->data);
    b_fail(msg, file_hint_errno(e), loc, "runtime");
  }
  BValue out = b_list_new();
  struct dirent *ent;
  while ((ent = readdir(dir)) != NULL) {
    if (strcmp(ent->d_name, ".") == 0 || strcmp(ent->d_name, "..") == 0) continue;
    b_list_add(out.as.list, b_str(ent->d_name));
  }
  closedir(dir);
  BList *l = out.as.list;
  if (l->len > 1) {
    char **names = (char **)malloc(sizeof(char *) * (size_t)l->len);
    if (names != NULL) {
      for (int i = 0; i < l->len; i += 1) names[i] = l->items[i].as.str->data;
      qsort(names, (size_t)l->len, sizeof(char *), cmp_strings);
      BValue sorted = b_list_new();
      for (int i = 0; i < l->len; i += 1) b_list_add(sorted.as.list, b_str(names[i]));
      free(names);
      return sorted;
    }
  }
  return out;
}

BValue b_files_remove(BValue path, BLoc loc) {
  BStr *p = b_need_str(path, "files.remove", "path", loc);
  if (unlink(p->data) != 0) {
    int e = errno;
    if (e == EISDIR) {
      char msg[256];
      snprintf(msg, sizeof(msg), "'%s' is a folder.", p->data);
      b_fail(msg, "files.remove removes files only. Remove the files in the folder first.", loc, "runtime");
    }
    char msg[256];
    snprintf(msg, sizeof(msg), "I cannot remove the file '%s'.", p->data);
    b_fail(msg, file_hint_errno(e), loc, "runtime");
  }
  return b_null();
}

BValue b_files_make_folder(BValue path, BLoc loc) {
  BStr *p = b_need_str(path, "files.make_folder", "path", loc);
  char *copy = b_memdup(p->data, (size_t)p->len);
  int len = p->len;
  while (len > 1 && copy[len - 1] == '/') {
    copy[len - 1] = '\0';
    len -= 1;
  }
  for (int i = 1; i < len; i += 1) {
    if (copy[i] == '/') {
      copy[i] = '\0';
      if (mkdir(copy, 0777) != 0 && errno != EEXIST) {
        int e = errno;
        char msg[256];
        snprintf(msg, sizeof(msg), "I cannot make the folder '%s'.", p->data);
        b_fail(msg, file_hint_errno(e), loc, "runtime");
      }
      copy[i] = '/';
    }
  }
  if (mkdir(copy, 0777) != 0 && errno != EEXIST) {
    int e = errno;
    char msg[256];
    snprintf(msg, sizeof(msg), "I cannot make the folder '%s'.", p->data);
    b_fail(msg, file_hint_errno(e), loc, "runtime");
  }
  return b_null();
}
